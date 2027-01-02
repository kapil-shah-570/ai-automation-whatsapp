import { Types } from 'mongoose';
import { KnowledgeChunkModel, KnowledgeDocumentModel } from './knowledge.model';
import { chunkText, extractText, fetchUrlText, type KbFileKind } from './extract';
import { AiProviderError, cosine, embed, tryResolveAiConfig } from '../ai/ai.client';
import { tokens as wordTokens } from '../trained-answers/match';
import { enqueue, QUEUES } from '../../queue/queues';
import { NotFound, Unprocessable } from '../../common/errors';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';
import { safeUnlink } from '../../storage/local-storage';
import { notify } from '../notifications/notifications.service';
import { env } from '../../config/env';
import { logger } from '../../common/logger';

const MAX_CHARS = 1_500_000;

export const listDocuments = async (orgId: string, q: { page: number; limit: number; search?: string; status?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.status) filter.status = q.status;
  if (q.search) filter.title = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([KnowledgeDocumentModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).lean(), KnowledgeDocumentModel.countDocuments(filter)]);
  return { items, meta: pageMeta(q, total) };
};

const queueIngest = (orgId: string, documentId: string) => enqueue(QUEUES.ai, 'kb-ingest', { organizationId: orgId, documentId }, { idempotencyKey: `kb-${documentId}-${Date.now()}` });

export const createDocument = async (orgId: string, actorId: string, input: { title: string; sourceType: 'file' | 'url' | 'text'; fileName?: string; fileKind?: KbFileKind; filePath?: string; url?: string; rawText?: string; tags?: string[] }) => {
  const doc = await new KnowledgeDocumentModel({ ...input, organizationId: orgId, createdBy: actorId, status: 'pending' }).save();
  await queueIngest(orgId, String(doc._id));
  const { filePath: _f, rawText: _r, ...safe } = doc.toObject();
  return safe;
};

export const updateDocument = async (orgId: string, id: string, patch: { title?: string; enabled?: boolean; tags?: string[] }) => {
  const doc = await KnowledgeDocumentModel.findOneAndUpdate({ _id: id, organizationId: orgId }, { $set: patch }, { returnDocument: 'after' }).lean();
  if (!doc) throw NotFound('Document');
  if (patch.enabled !== undefined) await KnowledgeChunkModel.updateMany({ documentId: id }, { enabled: patch.enabled });
  return doc;
};

export const deleteDocument = async (orgId: string, id: string) => {
  const doc = await KnowledgeDocumentModel.findOne({ _id: id, organizationId: orgId }).select('+filePath');
  if (!doc) throw NotFound('Document');
  await KnowledgeChunkModel.deleteMany({ documentId: id });
  await safeUnlink(doc.filePath);
  await doc.deleteOne();
};

export const reprocessDocument = async (orgId: string, id: string) => {
  const r = await KnowledgeDocumentModel.updateOne({ _id: id, organizationId: orgId }, { status: 'pending', error: null });
  if (!r.matchedCount) throw NotFound('Document');
  await queueIngest(orgId, id);
};

export const documentChunks = async (orgId: string, id: string) => KnowledgeChunkModel.find({ organizationId: orgId, documentId: id }).sort({ index: 1 }).limit(200).lean();

/** Job: extract → chunk → embed → store. Replaces previous chunks atomically-enough (insert new, then delete old). */
export const ingestDocument = async (data: { organizationId: string; documentId: string }) => {
  const doc = await KnowledgeDocumentModel.findOne({ _id: data.documentId, organizationId: data.organizationId }).select('+filePath +rawText');
  if (!doc) return { skipped: 'missing' };
  doc.set({ status: 'processing', error: undefined });
  await doc.save();
  try {
    let text = '';
    if (doc.sourceType === 'file') text = await extractText(doc.fileKind as KbFileKind, doc.filePath!);
    else if (doc.sourceType === 'url') {
      const r = await fetchUrlText(doc.url!);
      text = r.text;
      if (r.title && doc.title === doc.url) doc.title = r.title.slice(0, 300);
    } else text = doc.rawText ?? '';
    if (text.length < 20) throw Unprocessable('No readable text found in this source');
    if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS);
    const chunks = chunkText(text);
    // Without an AI that can make "meaning" vectors (e.g. only Meta AI is connected) the text is still stored and searched by words.
    const ecfg = await tryResolveAiConfig(data.organizationId, 'embed');
    let learned: { vectors: number[][]; model: string } = { vectors: [], model: WORDS_ONLY };
    let aiProblem: string | undefined;
    if (ecfg) {
      try {
        learned = await embed(data.organizationId, chunks.map((c) => `${doc.title}\n\n${c}`), ecfg);
      } catch (err) {
        // The AI is out of credits, its key was rejected or it is down: keep the source, searchable by words.
        if (!(err instanceof AiProviderError)) throw err;
        aiProblem = err.message;
      }
    }
    const { vectors, model } = learned;
    const docsToInsert = chunks.map((t, i) => ({ _id: new Types.ObjectId(), organizationId: doc.organizationId, documentId: doc._id, index: i, text: t, embedding: vectors[i], enabled: doc.enabled }));
    const inserted = await KnowledgeChunkModel.insertMany(docsToInsert, { ordered: true });
    await KnowledgeChunkModel.deleteMany({ documentId: doc._id, _id: { $nin: inserted.map((c) => c._id) } });
    doc.set({ status: 'ready', chunkCount: chunks.length, charCount: text.length, embeddingModel: model, processedAt: new Date() });
    await doc.save();
    if (aiProblem) {
      logger.warn({ documentId: data.documentId, aiProblem }, 'Knowledge saved for word search only: the AI could not read it');
      await notify({ organizationId: data.organizationId, category: 'system', title: `Saved "${doc.title}" for word search only`, body: `${aiProblem} The source is saved and the auto-reply can already use it by matching words. Once the AI works again, press "Re-learn now" on the AI setup page to search it by meaning too.`, link: '/ai-setup', severity: 'warning', permission: 'knowledge:manage' });
    }
    return { chunks: chunks.length, wordsOnly: model === WORDS_ONLY };
  } catch (err) {
    const message = (err as Error).message;
    doc.set({ status: 'failed', error: message.slice(0, 500) });
    await doc.save();
    logger.warn({ err, documentId: data.documentId }, 'Knowledge ingestion failed');
    await notify({ organizationId: data.organizationId, category: 'system', title: `Knowledge source failed: ${doc.title}`, body: message, link: '/knowledge-base', severity: 'error', permission: 'knowledge:manage' });
    // configuration/content problems are permanent; let provider outages retry
    if ((err as { retryable?: boolean }).retryable) throw err;
    return { failed: message };
  }
};

/** embeddingModel of sources stored without vectors (searched by words only). */
export const WORDS_ONLY = 'none';

/**
 * Share of the question's important words found in a text, on the same scale as "meaning" scores
 * (all words ≈ 0.8, two of three ≈ 0.62, one of three ≈ 0.43, none = 0), so confidence works the same for both.
 */
export const wordCoverage = (query: string, text: string) => {
  const q = wordTokens(query);
  if (!q.length) return 0;
  const t = new Set(wordTokens(text));
  const share = q.filter((w) => t.has(w)).length / q.length;
  return share ? 0.25 + share * 0.55 : 0;
};

export interface RetrievedChunk { chunkId: string; documentId: string; title: string; text: string; score: number }

/**
 * Search over enabled chunks: by meaning (Atlas $vectorSearch when configured, else in-app cosine) when an embedding AI is
 * available, and by words for chunks stored without vectors, from another model, or when the embedding AI is down.
 */
export const searchKnowledge = async (orgId: string, query: string, k = 5, minScore = 0.25): Promise<{ results: RetrievedChunk[]; tokens: number }> => {
  const total = await KnowledgeChunkModel.countDocuments({ organizationId: orgId, enabled: true });
  if (!total) return { results: [], tokens: 0 };
  let qv: number[] | null = null;
  let tokens = 0;
  const ecfg = await tryResolveAiConfig(orgId, 'embed');
  if (ecfg) {
    try { const e = await embed(orgId, [query], ecfg); qv = e.vectors[0] ?? null; tokens = e.tokens; } catch (err) { logger.warn({ err, orgId }, 'Knowledge search: embedding failed, searching by words'); }
  }
  let scored: { _id: Types.ObjectId; documentId: Types.ObjectId; text: string; score: number }[];
  if (env.KB_VECTOR_INDEX && qv) {
    scored = await KnowledgeChunkModel.aggregate([
      { $vectorSearch: { index: env.KB_VECTOR_INDEX, path: 'embedding', queryVector: qv, numCandidates: k * 20, limit: k, filter: { organizationId: new Types.ObjectId(orgId), enabled: true } } },
      { $project: { documentId: 1, text: 1, score: { $meta: 'vectorSearchScore' } } },
    ]);
  } else {
    const heap: typeof scored = [];
    const cursor = KnowledgeChunkModel.find({ organizationId: orgId, enabled: true }).select('+embedding documentId text').lean().cursor({ batchSize: 500 });
    for await (const c of cursor) {
      const v = c.embedding as number[] | undefined;
      const score = qv && v?.length === qv.length ? cosine(qv, v) : wordCoverage(query, c.text);
      if (heap.length < k) heap.push({ _id: c._id, documentId: c.documentId, text: c.text, score });
      else if (score > heap[heap.length - 1]!.score) heap[heap.length - 1] = { _id: c._id, documentId: c.documentId, text: c.text, score };
      heap.sort((a, b) => b.score - a.score);
    }
    scored = heap;
  }
  const filtered = scored.filter((s) => s.score >= minScore);
  const titles = new Map((await KnowledgeDocumentModel.find({ _id: { $in: filtered.map((s) => s.documentId) } }).select('title').lean()).map((d) => [String(d._id), d.title]));
  return { results: filtered.map((s) => ({ chunkId: String(s._id), documentId: String(s.documentId), title: titles.get(String(s.documentId)) ?? 'Document', text: s.text, score: Math.round(s.score * 1000) / 1000 })), tokens };
};

/** About 10,000 tokens: a normal business's price list, FAQ and policies, without making each reply expensive. */
const WHOLE_MAX_CHARS = 30_000;

/**
 * Every enabled chunk, for an AI that can read it all at once. Null when search by meaning is available (it finds the
 * right parts by itself) or when there is too much to read for each reply. Score 0: not matched by the search.
 */
export const readWholeKnowledge = async (orgId: string, maxChars = WHOLE_MAX_CHARS): Promise<RetrievedChunk[] | null> => {
  if (await tryResolveAiConfig(orgId, 'embed')) return null;
  const [size] = await KnowledgeChunkModel.aggregate<{ chars: number }>([
    { $match: { organizationId: new Types.ObjectId(orgId), enabled: true } }, { $group: { _id: null, chars: { $sum: { $strLenCP: '$text' } } } },
  ]);
  if (!size || size.chars > maxChars) return null;
  const chunks = await KnowledgeChunkModel.find({ organizationId: orgId, enabled: true }).sort({ documentId: 1, index: 1 }).select('documentId text').lean();
  const titles = new Map((await KnowledgeDocumentModel.find({ _id: { $in: chunks.map((c) => c.documentId) } }).select('title').lean()).map((d) => [String(d._id), d.title]));
  return chunks.map((c) => ({ chunkId: String(c._id), documentId: String(c.documentId), title: titles.get(String(c.documentId)) ?? 'Document', text: c.text, score: 0 }));
};

/** Ready sources learned with a different "meaning" model than the one in use now (e.g. after switching OpenAI → Gemini). */
export const staleKnowledge = async (orgId: string) => {
  const ecfg = await tryResolveAiConfig(orgId, 'embed');
  if (!ecfg) return { model: WORDS_ONLY, stale: 0 };
  const stale = await KnowledgeDocumentModel.countDocuments({ organizationId: orgId, status: 'ready', embeddingModel: { $ne: ecfg.embeddingModel } });
  return { model: ecfg.embeddingModel, stale };
};

/** Re-learns every source made with an older model, so search by meaning works for all of them. */
export const relearnKnowledge = async (orgId: string) => {
  const ecfg = await tryResolveAiConfig(orgId, 'embed');
  if (!ecfg) return { queued: 0 };
  const docs = await KnowledgeDocumentModel.find({ organizationId: orgId, status: 'ready', embeddingModel: { $ne: ecfg.embeddingModel } }).select('_id').limit(500).lean();
  for (const d of docs) await reprocessDocument(orgId, String(d._id));
  return { queued: docs.length };
};

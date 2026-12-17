import { Types } from 'mongoose';
import { KnowledgeChunkModel, KnowledgeDocumentModel } from './knowledge.model';
import { chunkText, extractText, fetchUrlText, type KbFileKind } from './extract';
import { cosine, embed } from '../ai/ai.client';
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
    const { vectors, model } = await embed(data.organizationId, chunks.map((c) => `${doc.title}\n\n${c}`));
    const docsToInsert = chunks.map((t, i) => ({ _id: new Types.ObjectId(), organizationId: doc.organizationId, documentId: doc._id, index: i, text: t, embedding: vectors[i], enabled: doc.enabled }));
    const inserted = await KnowledgeChunkModel.insertMany(docsToInsert, { ordered: true });
    await KnowledgeChunkModel.deleteMany({ documentId: doc._id, _id: { $nin: inserted.map((c) => c._id) } });
    doc.set({ status: 'ready', chunkCount: chunks.length, charCount: text.length, embeddingModel: model, processedAt: new Date() });
    await doc.save();
    return { chunks: chunks.length };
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

export interface RetrievedChunk { chunkId: string; documentId: string; title: string; text: string; score: number }

/** Semantic search over enabled chunks: Atlas $vectorSearch when configured, otherwise in-app cosine similarity. */
export const searchKnowledge = async (orgId: string, query: string, k = 5, minScore = 0.25): Promise<{ results: RetrievedChunk[]; tokens: number }> => {
  const total = await KnowledgeChunkModel.countDocuments({ organizationId: orgId, enabled: true });
  if (!total) return { results: [], tokens: 0 };
  const { vectors, tokens } = await embed(orgId, [query]);
  const qv = vectors[0]!;
  let scored: { _id: Types.ObjectId; documentId: Types.ObjectId; text: string; score: number }[];
  if (env.KB_VECTOR_INDEX) {
    scored = await KnowledgeChunkModel.aggregate([
      { $vectorSearch: { index: env.KB_VECTOR_INDEX, path: 'embedding', queryVector: qv, numCandidates: k * 20, limit: k, filter: { organizationId: new Types.ObjectId(orgId), enabled: true } } },
      { $project: { documentId: 1, text: 1, score: { $meta: 'vectorSearchScore' } } },
    ]);
  } else {
    const heap: typeof scored = [];
    const cursor = KnowledgeChunkModel.find({ organizationId: orgId, enabled: true }).select('+embedding documentId text').lean().cursor({ batchSize: 500 });
    for await (const c of cursor) {
      if (!c.embedding?.length) continue;
      const score = cosine(qv, c.embedding as number[]);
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

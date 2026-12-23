import { Types } from 'mongoose';
import { MessageModel } from '../conversations/message.model';
import { CustomerModel } from '../customers/customer.model';
import { OrganizationModel } from '../organizations/organization.model';
import { cosine, embed, tryResolveAiConfig } from '../ai/ai.client';
import { GREETING, looksLikeQuestion, tokens, wordScore } from '../trained-answers/match';
import { logger } from '../../common/logger';
import { NotFound } from '../../common/errors';
import { pageMeta, toSkip } from '../../common/utils/pagination';
import { ChatMemoryModel, ChatMemoryStateModel } from './chat-memory.model';

/** Most memories kept per organization (oldest are dropped). */
export const MAX_MEMORIES = 3000;
const BATCH = 400;
const SEMANTIC_MIN = 0.6;
const WORDS_MIN = 0.45;

// ---------- Cleaning ----------

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
/** 9+ digits, allowing spaces, dots and dashes: phone, card and account numbers (prices stay). */
const LONG_NUMBER = /\+?\d(?:[\s.-]?\d){8,}/g;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Masks emails, long numbers and the customer's own name, so other customers never see them. */
export const maskPersonal = (text: string, names: string[] = []) => {
  let t = text.replace(EMAIL, '[email]').replace(LONG_NUMBER, '[number]');
  for (const n of names.filter((x) => x.length >= 3)) t = t.replace(new RegExp(`(^|[^\\p{L}])${escape(n)}(?=$|[^\\p{L}])`, 'giu'), '$1[name]');
  return t.replace(/[ \t]+/g, ' ').trim();
};

/** The part of an email the person actually wrote (no quoted history below it). */
const ownText = (s: string) => s.split(/\n(?:On .{0,200}wrote:|-{2,}\s*Original Message|>)/i)[0]!.trim();

/** A reply worth learning from: says something real, not just "ok" or "thanks". */
export const usefulAnswer = (t: string) => t.length >= 12 && !GREETING.test(t) && tokens(t).length >= 3;

type Msg = { _id: Types.ObjectId; body?: string | null; type?: string | null; media?: { transcript?: string | null; description?: string | null } | null };
const textOf = (m: Msg) => String(m.body || (m.media?.transcript ? m.media.transcript : '') || '').trim();

// ---------- Learning ----------

/**
 * Learns from replies written by people on the team since the last run: each reply is paired with the customer
 * messages it answered. Runs in the background (hourly and on "Learn now").
 */
export const learnFromChats = async (orgId: string) => {
  const org = await OrganizationModel.findById(orgId).select('settings.ai.learnFromChats').lean();
  if ((org?.settings as { ai?: { learnFromChats?: boolean } } | undefined)?.ai?.learnFromChats === false) return { skipped: 'disabled' };
  const state = await ChatMemoryStateModel.findOneAndUpdate({ organizationId: orgId }, { $set: { learning: true, error: null } }, { upsert: true, returnDocument: 'after' }).lean();
  try {
    const replies = await MessageModel.find({
      organizationId: orgId, direction: 'outbound', source: 'agent', type: { $in: ['text', 'email'] }, body: { $nin: [null, ''] },
      status: { $nin: ['failed', 'blocked', 'cancelled'] }, ...(state?.lastMessageId ? { _id: { $gt: state.lastMessageId } } : {}),
    }).sort({ _id: 1 }).limit(BATCH).select('_id conversationId customerId channel body sentBy createdAt').lean();

    const names = new Map<string, string[]>();
    const pairs: { conversationId: Types.ObjectId; channel: 'whatsapp' | 'email'; question: string; answer: string; replyMessageId: Types.ObjectId; answeredBy?: Types.ObjectId; answeredAt: Date }[] = [];
    for (const r of replies) {
      const answerRaw = r.channel === 'email' ? ownText(String(r.body)) : String(r.body).trim();
      if (!usefulAnswer(answerRaw)) continue;
      const prev = await MessageModel.findOne({ conversationId: r.conversationId, direction: 'outbound', _id: { $lt: r._id } }).sort({ _id: -1 }).select('_id').lean();
      const asked = await MessageModel.find({ conversationId: r.conversationId, direction: 'inbound', _id: { $lt: r._id, ...(prev ? { $gt: prev._id } : {}) } })
        .sort({ _id: 1 }).limit(5).select('_id body type media').lean();
      const questionRaw = asked.map((m) => (r.channel === 'email' ? ownText(textOf(m as Msg)) : textOf(m as Msg))).filter(Boolean).join('\n').slice(0, 1500);
      if (!looksLikeQuestion(questionRaw.slice(0, 400))) continue;
      const cid = String(r.customerId);
      if (!names.has(cid)) {
        const c = await CustomerModel.findById(r.customerId).select('fullName').lean();
        names.set(cid, String(c?.fullName ?? '').split(/\s+/).filter(Boolean));
      }
      const n = names.get(cid)!;
      pairs.push({
        conversationId: r.conversationId, channel: r.channel as 'whatsapp' | 'email', replyMessageId: r._id, answeredBy: r.sentBy ?? undefined, answeredAt: r.createdAt,
        question: maskPersonal(questionRaw, n), answer: maskPersonal(answerRaw.slice(0, 1500), n),
      });
    }

    let vectors: number[][] = [];
    let model: string | undefined;
    const ecfg = pairs.length ? await tryResolveAiConfig(orgId, 'embed') : null;
    if (ecfg) {
      try { const e = await embed(orgId, pairs.map((p) => p.question), ecfg); vectors = e.vectors; model = e.model; } catch (err) { logger.warn({ err, orgId }, 'Chat learning: embedding failed, word matching only'); }
    }
    if (pairs.length) {
      await ChatMemoryModel.bulkWrite(pairs.map((p, i) => ({
        updateOne: { filter: { organizationId: orgId, replyMessageId: p.replyMessageId }, update: { $setOnInsert: { organizationId: orgId, ...p, ...(vectors[i] ? { vector: vectors[i], embeddingModel: model } : {}) } }, upsert: true },
      })), { ordered: false });
    }
    await trim(orgId);
    const last = replies.at(-1)?._id ?? state?.lastMessageId;
    await ChatMemoryStateModel.updateOne({ organizationId: orgId }, { $set: { learning: false, lastRunAt: new Date(), ...(last ? { lastMessageId: last } : {}) } });
    return { checked: replies.length, learned: pairs.length, more: replies.length === BATCH };
  } catch (err) {
    await ChatMemoryStateModel.updateOne({ organizationId: orgId }, { $set: { learning: false, error: (err as Error).message.slice(0, 300) } });
    throw err;
  }
};

const trim = async (orgId: string) => {
  const extra = (await ChatMemoryModel.countDocuments({ organizationId: orgId })) - MAX_MEMORIES;
  if (extra <= 0) return;
  const old = await ChatMemoryModel.find({ organizationId: orgId }).sort({ answeredAt: 1 }).limit(extra).select('_id').lean();
  await ChatMemoryModel.deleteMany({ _id: { $in: old.map((o) => o._id) } });
};

/** Organizations that have new replies from their team since they last learned (for the hourly job). */
export const orgsToLearn = async () => {
  const orgs = await OrganizationModel.find({ 'settings.ai.learnFromChats': { $ne: false } }).select('_id').lean();
  const out: string[] = [];
  for (const o of orgs) {
    const st = await ChatMemoryStateModel.findOne({ organizationId: o._id }).select('lastMessageId').lean();
    const fresh = await MessageModel.exists({ organizationId: o._id, direction: 'outbound', source: 'agent', ...(st?.lastMessageId ? { _id: { $gt: st.lastMessageId } } : {}) });
    if (fresh) out.push(String(o._id));
  }
  return out;
};

// ---------- Recall ----------

export interface Recalled { id: string; question: string; answer: string; score: number; method: 'meaning' | 'words'; answeredAt: Date }

/** Past team answers to questions like this one, best first. Never throws (returns [] on any problem). */
export const recallMemory = async (orgId: string, query: string, k = 3): Promise<Recalled[]> => {
  try {
    const q = query.trim().slice(0, 1000);
    if (!q || !(await ChatMemoryModel.exists({ organizationId: orgId }))) return [];
    const words = tokens(q).slice(0, 12).join(' ');
    const [byWords, recent] = await Promise.all([
      words ? ChatMemoryModel.find({ organizationId: orgId, $text: { $search: words } }).sort({ score: { $meta: 'textScore' } }).limit(40).select('+vector question answer answeredAt').lean() : [],
      ChatMemoryModel.find({ organizationId: orgId, vector: { $exists: true } }).sort({ answeredAt: -1 }).limit(200).select('+vector question answer answeredAt').lean(),
    ]);
    const pool = new Map([...byWords, ...recent].map((m) => [String(m._id), m]));
    let qv: number[] | null = null;
    if ([...pool.values()].some((m) => m.vector?.length)) {
      const ecfg = await tryResolveAiConfig(orgId, 'embed');
      if (ecfg) qv = (await embed(orgId, [q], ecfg).catch(() => null))?.vectors[0] ?? null;
    }
    const scored = [...pool.values()].map((m) => {
      const sem = qv && m.vector?.length ? cosine(qv, m.vector as number[]) : 0;
      const w = wordScore(q, m.question);
      const best = sem >= SEMANTIC_MIN && sem >= w ? { score: sem, method: 'meaning' as const } : { score: w, method: 'words' as const };
      return { id: String(m._id), question: m.question, answer: m.answer, answeredAt: m.answeredAt, ...best, ok: sem >= SEMANTIC_MIN || w >= WORDS_MIN };
    }).filter((m) => m.ok).sort((a, b) => b.score - a.score).slice(0, k);
    if (scored.length) void ChatMemoryModel.updateMany({ _id: { $in: scored.map((s) => s.id) } }, { $inc: { used: 1 } }).catch(() => undefined);
    return scored.map(({ ok: _ok, ...r }) => ({ ...r, score: Math.round(r.score * 1000) / 1000 }));
  } catch (err) {
    logger.debug({ err, orgId }, 'Chat memory recall failed');
    return [];
  }
};

// ---------- Management ----------

export const memoryOverview = async (orgId: string) => {
  const [total, embedded, state, org] = await Promise.all([
    ChatMemoryModel.countDocuments({ organizationId: orgId }),
    ChatMemoryModel.countDocuments({ organizationId: orgId, vector: { $exists: true } }),
    ChatMemoryStateModel.findOne({ organizationId: orgId }).lean(),
    OrganizationModel.findById(orgId).select('settings.ai.learnFromChats').lean(),
  ]);
  return {
    enabled: (org?.settings as { ai?: { learnFromChats?: boolean } } | undefined)?.ai?.learnFromChats !== false,
    total, embedded, max: MAX_MEMORIES, learning: !!state?.learning, lastRunAt: state?.lastRunAt ?? null, error: state?.error ?? null,
  };
};

export const listMemories = async (orgId: string, q: { page: number; limit: number; search?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.search) filter.$text = { $search: q.search };
  const [items, total] = await Promise.all([
    ChatMemoryModel.find(filter).sort({ answeredAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('answeredBy', 'fullName').lean(),
    ChatMemoryModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

export const deleteMemory = async (orgId: string, id: string) => {
  const r = await ChatMemoryModel.deleteOne({ _id: id, organizationId: orgId });
  if (!r.deletedCount) throw NotFound('Learned reply');
};

/** Forgets everything learned from chats. Learning starts again from now (older chats are not re-read). */
export const forgetAll = async (orgId: string) => {
  const r = await ChatMemoryModel.deleteMany({ organizationId: orgId });
  const last = await MessageModel.findOne({ organizationId: orgId }).sort({ _id: -1 }).select('_id').lean();
  await ChatMemoryStateModel.updateOne({ organizationId: orgId }, { $set: { lastMessageId: last?._id, error: null } }, { upsert: true });
  return { deleted: r.deletedCount };
};

/** Re-makes vectors made with another model (after switching AI). */
export const relearnMemory = async (orgId: string) => {
  const ecfg = await tryResolveAiConfig(orgId, 'embed');
  if (!ecfg) return 0;
  const docs = await ChatMemoryModel.find({ organizationId: orgId, embeddingModel: { $ne: ecfg.embeddingModel } }).select('question').limit(MAX_MEMORIES).lean();
  for (let i = 0; i < docs.length; i += 96) {
    const part = docs.slice(i, i + 96);
    const { vectors, model } = await embed(orgId, part.map((d) => d.question), ecfg);
    await ChatMemoryModel.bulkWrite(part.map((d, j) => ({ updateOne: { filter: { _id: d._id }, update: { $set: { vector: vectors[j], embeddingModel: model } } } })));
  }
  return docs.length;
};

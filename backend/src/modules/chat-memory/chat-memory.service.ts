import { Types } from 'mongoose';
import { ConversationModel } from '../conversations/conversation.model';
import { MessageModel, type MessageStatus } from '../conversations/message.model';
import { CustomerModel } from '../customers/customer.model';
import { OrganizationModel } from '../organizations/organization.model';
import { cosine, embed, tryResolveAiConfig } from '../ai/ai.client';
import { GREETING, tokens, wordScore } from '../trained-answers/match';
import { logger } from '../../common/logger';
import { NotFound } from '../../common/errors';
import { htmlToPlain } from '../knowledge-base/extract';
import { AiInteractionModel } from '../ai/ai-interaction.model';
import { AuditLogModel } from '../audit-logs/audit-log.model';
import { pageMeta, toSkip } from '../../common/utils/pagination';
import { ChatMemoryModel, ChatMemoryStateModel } from './chat-memory.model';

const BATCH = 400;
/** Raise when learning finds more than before: every business's older chats are then read again once (nothing is learned twice). */
const VERSION = 2;
/** The AI's own answers count only after a day in which nobody on the team had to step in. */
const SETTLE_MS = 24 * 3600_000;
const AI_CONFIDENT = 0.8;
const NO_FACTS = ['trained_answer', 'greeting', 'thanks', 'goodbye', 'small_talk', 'acknowledgement'];
/** Replies written shortly after each other belong to one answer. */
const SAME_ANSWER_MS = 10 * 60_000;
const MAX_TEXT = 1500;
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

/** A customer message that asks or says something ("price?" counts, "ok" and "thanks" do not). */
const saysSomething = (t: string) => t.trim().length >= 4 && !GREETING.test(t.trim()) && tokens(t).length >= 1;
/** Emails we send are stored as HTML: learn the words, not the tags. */
const replyText = (channel: string, body: string) => ownText(channel === 'email' && /<[a-z][^>]*>/i.test(body) ? htmlToPlain(body) : body.trim());

// ---------- Learning ----------

interface Pair { conversationId: Types.ObjectId; channel: 'whatsapp' | 'email'; question: string; answer: string; learnedFrom: 'team' | 'ai'; replyMessageId: Types.ObjectId; answeredBy?: Types.ObjectId; answeredAt: Date }

const nameReader = () => {
  const names = new Map<string, string[]>();
  return async (customerId: unknown) => {
    const id = String(customerId);
    if (!names.has(id)) names.set(id, String((await CustomerModel.findById(id).select('fullName').lean())?.fullName ?? '').split(/\s+/).filter(Boolean));
    return names.get(id)!;
  };
};
const NOT_SENT: MessageStatus[] = ['failed', 'blocked', 'cancelled'];
/** Not an answer: the "please wait, connecting you with our team" message, and bulk or automatic sends. */
const REAL_REPLY = { direction: 'outbound' as const, source: { $in: ['agent' as const, 'ai' as const] }, status: { $nin: NOT_SENT }, idempotencyKey: { $not: /^ai-hold-/ } };

/** Replies written by people on the team, each with the customer messages it answered. */
const fromTeam = async (orgId: string, after: Types.ObjectId | undefined, namesOf: ReturnType<typeof nameReader>) => {
  const replies = await MessageModel.find({
    organizationId: orgId, direction: 'outbound', source: 'agent', type: { $in: ['text', 'email'] }, body: { $nin: [null, ''] },
    status: { $nin: NOT_SENT }, ...(after ? { _id: { $gt: after } } : {}),
  }).sort({ _id: 1 }).limit(BATCH).select('_id conversationId customerId channel body sentBy createdAt').lean();
  const pairs: Pair[] = [];
  /** Reply → the answer it became part of, so a second message right after it is added to the same answer. */
  const partOf = new Map<string, Pair>();
  for (const r of replies) {
    const channel = r.channel as 'whatsapp' | 'email';
    const answerRaw = replyText(channel, String(r.body));
    const before = { organizationId: orgId, conversationId: r.conversationId };
    const prevAgent = await MessageModel.findOne({ ...before, ...REAL_REPLY, source: 'agent', _id: { $lt: r._id } }).sort({ _id: -1 }).select('_id createdAt').lean();
    const lastAsked = await MessageModel.findOne({ ...before, direction: 'inbound', _id: { $lt: r._id, ...(prevAgent ? { $gt: prevAgent._id } : {}) } }).sort({ _id: -1 }).select('_id').lean();
    if (!lastAsked) {
      // No new question since the last reply: the rest of the same answer, sent as another message.
      const whole = prevAgent && r.createdAt.getTime() - prevAgent.createdAt.getTime() <= SAME_ANSWER_MS ? partOf.get(String(prevAgent._id)) : undefined;
      if (whole && usefulAnswer(answerRaw)) {
        whole.answer = `${whole.answer}\n${maskPersonal(answerRaw, await namesOf(r.customerId))}`.slice(0, MAX_TEXT);
        partOf.set(String(r._id), whole);
      }
      continue;
    }
    if (!usefulAnswer(answerRaw)) continue;
    // Everything the customer wrote since the last real answer. An AI answer the team then corrected still leads to its question.
    const answered = await MessageModel.findOne({ ...before, ...REAL_REPLY, _id: { $lt: lastAsked._id } }).sort({ _id: -1 }).select('_id').lean();
    const asked = (await MessageModel.find({ ...before, direction: 'inbound', _id: { $lte: lastAsked._id, ...(answered ? { $gt: answered._id } : {}) } }).sort({ _id: -1 }).limit(5).select('_id body type media').lean()).reverse();
    const questionRaw = asked.map((m) => (channel === 'email' ? ownText(textOf(m as Msg)) : textOf(m as Msg))).filter((t) => t && !GREETING.test(t)).join('\n').slice(0, MAX_TEXT);
    if (!saysSomething(questionRaw)) continue;
    const n = await namesOf(r.customerId);
    const pair: Pair = {
      conversationId: r.conversationId, channel, learnedFrom: 'team', replyMessageId: r._id, answeredBy: r.sentBy ?? undefined, answeredAt: r.createdAt,
      question: maskPersonal(questionRaw, n), answer: maskPersonal(answerRaw.slice(0, MAX_TEXT), n),
    };
    pairs.push(pair); partOf.set(String(r._id), pair);
  }
  return { pairs, checked: replies.length, last: replies.at(-1)?._id };
};

/**
 * The AI's own answers that worked: confident, built on the business's knowledge or trained answers, not marked as wrong,
 * and no person had to step in during the next day.
 */
const fromAi = async (orgId: string, after: Types.ObjectId | undefined, namesOf: ReturnType<typeof nameReader>) => {
  const done = await AiInteractionModel.find({
    organizationId: orgId, kind: 'support_reply', action: 'auto_sent', createdAt: { $lte: new Date(Date.now() - SETTLE_MS) }, ...(after ? { _id: { $gt: after } } : {}),
  }).sort({ _id: 1 }).limit(BATCH).select('_id conversationId customerId input output intent confidence sources feedback createdAt').lean();
  const pairs: Pair[] = [];
  for (const i of done) {
    const answer = String(i.output ?? '').trim(); const question = ownText(String(i.input ?? ''));
    if ((i.confidence ?? 0) < AI_CONFIDENT || NO_FACTS.includes(String(i.intent)) || i.feedback?.rating === 'down' || !i.conversationId) continue;
    if (!i.sources.some((s) => s.type !== 'memory') || !usefulAnswer(answer) || !saysSomething(question)) continue;
    const next = { $gt: i.createdAt, $lte: new Date(i.createdAt.getTime() + SETTLE_MS) };
    const corrected = await MessageModel.exists({ organizationId: orgId, conversationId: i.conversationId, createdAt: next, $or: [{ direction: 'outbound', source: 'agent' }, { 'needsHuman.at': { $exists: true } }] });
    if (corrected) continue;
    const convo = await ConversationModel.findById(i.conversationId).select('channel').lean();
    if (!convo) continue;
    const n = await namesOf(i.customerId);
    pairs.push({ conversationId: i.conversationId, channel: convo.channel, learnedFrom: 'ai', replyMessageId: i._id, answeredAt: i.createdAt, question: maskPersonal(question.slice(0, MAX_TEXT), n), answer: maskPersonal(answer.slice(0, MAX_TEXT), n) });
  }
  return { pairs, checked: done.length, last: done.at(-1)?._id };
};

/** Where to start: after what was read before. After "Forget all", never anything older than that. */
const startFrom = async (orgId: string, state: { version?: number | null; lastMessageId?: Types.ObjectId | null; lastInteractionId?: Types.ObjectId | null } | null) => {
  if (state?.version === VERSION) return { message: state.lastMessageId ?? undefined, interaction: state.lastInteractionId ?? undefined };
  const forgotten = await AuditLogModel.findOne({ organizationId: orgId, action: 'chat_memory.forgotten' }).sort({ createdAt: -1 }).select('createdAt').lean() as { createdAt?: Date } | null;
  const from = forgotten?.createdAt ? Types.ObjectId.createFromTime(Math.floor(forgotten.createdAt.getTime() / 1000)) : undefined;
  return { message: from, interaction: from };
};

/**
 * Learns from every WhatsApp and email answer sent since the last run: what the team wrote, and the AI's own answers
 * that worked. Runs in the background (soon after each team reply, hourly, and on "Learn now"). Nothing learned is dropped.
 */
export const learnFromChats = async (orgId: string) => {
  const org = await OrganizationModel.findById(orgId).select('settings.ai.learnFromChats').lean();
  if ((org?.settings as { ai?: { learnFromChats?: boolean } } | undefined)?.ai?.learnFromChats === false) return { skipped: 'disabled' };
  const state = await ChatMemoryStateModel.findOneAndUpdate({ organizationId: orgId }, { $set: { learning: true, error: null } }, { upsert: true, returnDocument: 'after' }).lean();
  try {
    const from = await startFrom(orgId, state);
    const namesOf = nameReader();
    const team = await fromTeam(orgId, from.message, namesOf);
    const ai = await fromAi(orgId, from.interaction, namesOf);
    const pairs = [...team.pairs, ...ai.pairs];

    let vectors: number[][] = [];
    let model: string | undefined;
    const ecfg = pairs.length ? await tryResolveAiConfig(orgId, 'embed') : null;
    if (ecfg) {
      try {
        for (let i = 0; i < pairs.length; i += 96) { const e = await embed(orgId, pairs.slice(i, i + 96).map((p) => p.question), ecfg); vectors.push(...e.vectors); model = e.model; }
      } catch (err) { vectors = []; logger.warn({ err, orgId }, 'Chat learning: embedding failed, word matching only'); }
    }
    if (pairs.length) {
      await ChatMemoryModel.bulkWrite(pairs.map((p, i) => ({
        updateOne: { filter: { organizationId: orgId, replyMessageId: p.replyMessageId }, update: { $setOnInsert: { organizationId: orgId, ...p, ...(vectors[i] ? { vector: vectors[i], embeddingModel: model } : {}) } }, upsert: true },
      })), { ordered: false });
    }
    const lastMessageId = team.last ?? from.message; const lastInteractionId = ai.last ?? from.interaction;
    await ChatMemoryStateModel.updateOne({ organizationId: orgId }, { $set: { learning: false, lastRunAt: new Date(), version: VERSION, ...(lastMessageId ? { lastMessageId } : {}), ...(lastInteractionId ? { lastInteractionId } : {}) } });
    return { checked: team.checked + ai.checked, learned: pairs.length, more: team.checked === BATCH || ai.checked === BATCH };
  } catch (err) {
    await ChatMemoryStateModel.updateOne({ organizationId: orgId }, { $set: { learning: false, error: (err as Error).message.slice(0, 300) } });
    throw err;
  }
};

/** Organizations with answers to learn from since the last run (for the hourly job). */
export const orgsToLearn = async () => {
  const orgs = await OrganizationModel.find({ 'settings.ai.learnFromChats': { $ne: false } }).select('_id').lean();
  const out: string[] = [];
  for (const o of orgs) {
    const st = await ChatMemoryStateModel.findOne({ organizationId: o._id }).select('lastMessageId lastInteractionId version').lean();
    const known = st?.version === VERSION;
    const fresh = await MessageModel.exists({ organizationId: o._id, direction: 'outbound', source: 'agent', ...(known && st.lastMessageId ? { _id: { $gt: st.lastMessageId } } : {}) })
      ?? await AiInteractionModel.exists({ organizationId: o._id, kind: 'support_reply', action: 'auto_sent', createdAt: { $lte: new Date(Date.now() - SETTLE_MS) }, ...(known && st.lastInteractionId ? { _id: { $gt: st.lastInteractionId } } : {}) });
    if (fresh) out.push(String(o._id));
  }
  return out;
};

// ---------- Recall ----------

export interface Recalled { id: string; question: string; answer: string; score: number; method: 'meaning' | 'words'; answeredAt: Date; learnedFrom: 'team' | 'ai' }

/** How much closer an AI answer must be to come before one a person wrote. */
const TEAM_FIRST = 0.25;

/** Past answers to questions like this one, best first (the team's before the AI's own). Never throws (returns [] on any problem). */
export const recallMemory = async (orgId: string, query: string, k = 3): Promise<Recalled[]> => {
  try {
    const q = query.trim().slice(0, 1000);
    if (!q || !(await ChatMemoryModel.exists({ organizationId: orgId }))) return [];
    const words = tokens(q).slice(0, 12).join(' ');
    const fields = '+vector question answer answeredAt learnedFrom';
    const [byWords, recent, popular] = await Promise.all([
      words ? ChatMemoryModel.find({ organizationId: orgId, $text: { $search: words } }).sort({ score: { $meta: 'textScore' } }).limit(40).select(fields).lean() : [],
      ChatMemoryModel.find({ organizationId: orgId, vector: { $exists: true } }).sort({ answeredAt: -1 }).limit(200).select(fields).lean(),
      ChatMemoryModel.find({ organizationId: orgId, used: { $gt: 0 }, vector: { $exists: true } }).sort({ used: -1 }).limit(100).select(fields).lean(), // old answers that keep helping
    ]);
    const pool = new Map([...byWords, ...recent, ...popular].map((m) => [String(m._id), m]));
    let qv: number[] | null = null;
    if ([...pool.values()].some((m) => m.vector?.length)) {
      const ecfg = await tryResolveAiConfig(orgId, 'embed');
      if (ecfg) qv = (await embed(orgId, [q], ecfg).catch(() => null))?.vectors[0] ?? null;
    }
    const scored = [...pool.values()].map((m) => {
      const sem = qv && m.vector?.length ? cosine(qv, m.vector as number[]) : 0;
      const w = wordScore(q, m.question);
      const best = sem >= SEMANTIC_MIN && sem >= w ? { score: sem, method: 'meaning' as const } : { score: w, method: 'words' as const };
      return { id: String(m._id), question: m.question, answer: m.answer, answeredAt: m.answeredAt, learnedFrom: m.learnedFrom ?? 'team', ...best, ok: sem >= SEMANTIC_MIN || w >= WORDS_MIN };
    }).filter((m) => m.ok).sort((a, b) => b.score + (b.learnedFrom === 'team' ? TEAM_FIRST : 0) - a.score - (a.learnedFrom === 'team' ? TEAM_FIRST : 0)).slice(0, k);
    if (scored.length) void ChatMemoryModel.updateMany({ _id: { $in: scored.map((s) => s.id) } }, { $inc: { used: 1 } }).catch(() => undefined);
    return scored.map(({ ok: _ok, ...r }) => ({ ...r, score: Math.round(r.score * 1000) / 1000 }));
  } catch (err) {
    logger.debug({ err, orgId }, 'Chat memory recall failed');
    return [];
  }
};

// ---------- Management ----------

export const memoryOverview = async (orgId: string) => {
  const [total, embedded, ai, messages, state, org] = await Promise.all([
    ChatMemoryModel.countDocuments({ organizationId: orgId }),
    ChatMemoryModel.countDocuments({ organizationId: orgId, vector: { $exists: true } }),
    ChatMemoryModel.countDocuments({ organizationId: orgId, learnedFrom: 'ai' }),
    MessageModel.countDocuments({ organizationId: orgId }),
    ChatMemoryStateModel.findOne({ organizationId: orgId }).lean(),
    OrganizationModel.findById(orgId).select('settings.ai.learnFromChats').lean(),
  ]);
  return {
    enabled: (org?.settings as { ai?: { learnFromChats?: boolean } } | undefined)?.ai?.learnFromChats !== false,
    total, embedded, fromTeam: total - ai, fromAi: ai, messages, learning: !!state?.learning, lastRunAt: state?.lastRunAt ?? null, error: state?.error ?? null,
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
  const now = new Types.ObjectId();
  const last = await MessageModel.findOne({ organizationId: orgId }).sort({ _id: -1 }).select('_id').lean();
  await ChatMemoryStateModel.updateOne({ organizationId: orgId }, { $set: { lastMessageId: last?._id, lastInteractionId: now, version: VERSION, error: null } }, { upsert: true });
  return { deleted: r.deletedCount };
};

/** Re-makes vectors made with another model (after switching AI). */
export const relearnMemory = async (orgId: string) => {
  const ecfg = await tryResolveAiConfig(orgId, 'embed');
  if (!ecfg) return 0;
  const docs = await ChatMemoryModel.find({ organizationId: orgId, embeddingModel: { $ne: ecfg.embeddingModel } }).select('question').lean();
  for (let i = 0; i < docs.length; i += 96) {
    const part = docs.slice(i, i + 96);
    const { vectors, model } = await embed(orgId, part.map((d) => d.question), ecfg);
    await ChatMemoryModel.bulkWrite(part.map((d, j) => ({ updateOne: { filter: { _id: d._id }, update: { $set: { vector: vectors[j], embeddingModel: model } } } })));
  }
  return docs.length;
};

/** An AI answer someone marked as wrong is not repeated. */
export const unlearnAnswer = (orgId: string, interactionId: string) => ChatMemoryModel.deleteOne({ organizationId: orgId, learnedFrom: 'ai', replyMessageId: interactionId });

import { cosine, embed, tryResolveAiConfig } from '../ai/ai.client';
import { logger } from '../../common/logger';
import { TrainedAnswerModel } from './trained-answer.model';

/**
 * Finds the trained answers that fit a customer's message.
 * Two ways, best one wins:
 * - words: same important words (works without any AI key; handles "price?" vs "what is the price");
 * - meaning: AI embeddings of the question and every variation (handles other wording and other languages).
 */

/** At or above these the trained answer is a confident match ("exact" answers are sent as they are). */
export const SEMANTIC_STRONG = 0.82;
export const LEXICAL_STRONG = 0.86;
/** At or above these an answer is related enough to give the AI as context. */
export const SEMANTIC_RELATED = 0.55;
export const LEXICAL_RELATED = 0.45;
/** Longer messages usually ask several things: an exact answer would only cover one, so the AI writes the reply. */
export const EXACT_MAX_CHARS = 220;

const STOP = new Set(('a an the is are am was were be been do does did can could will would shall should may might i me my we our you your it its this that these those to of in on at for from with and or but if so as by about please pls plz hi hello hey dear sir madam ' +
  'what whats which who whom when where why how there here have has had any some much many get got want need tell know let us').split(' '));

/** Lower case, letters and digits only (any script), light plural trimming, no filler words. */
export const tokens = (s: string) => [...new Set(
  s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)),
)];
export const normalizeKey = (s: string) => tokens(s).sort().join(' ');

/** Messages that need no answer from knowledge: greetings, thanks, ok, emojis. */
export const GREETING = /^(hi+|hello+|hey+|hii+|namaste|namaskar|good (morning|afternoon|evening|night)|ok(ay)?|k|thanks?( you)?|thank u|ty|thx|yes|no|yeah|yep|nope|sure|done|great|nice|cool|👍|🙏|bye|see you|alright)[\s!.?🙏😊👍]*$/iu;
export const looksLikeQuestion = (t: string) => t.length >= 8 && t.length <= 400 && !GREETING.test(t) && tokens(t).length >= 2;

/** Dice similarity of the important words, 0..1. */
export const wordScore = (a: string, b: string) => {
  const x = tokens(a); const y = tokens(b);
  if (!x.length || !y.length) return a.trim().toLowerCase() === b.trim().toLowerCase() && a.trim() ? 1 : 0;
  const ys = new Set(y);
  const common = x.filter((w) => ys.has(w)).length;
  return (2 * common) / (x.length + y.length);
};

export interface TrainedLite {
  _id: unknown; question: string; variations: string[]; answer: string; mode: 'exact' | 'ai'; channels: string[]; keywords: string[];
  vectors?: { text: string; v: number[] }[]; embeddingModel?: string;
}
export interface TrainedMatch { answer: TrainedLite; score: number; method: 'words' | 'meaning' | 'keywords'; matchedText: string; strong: boolean }

const cache = new Map<string, { at: number; items: TrainedLite[] }>();
const CACHE_MS = 30_000;
export const forgetTrained = (orgId: string) => cache.delete(orgId);

const load = async (orgId: string) => {
  const c = cache.get(orgId);
  if (c && Date.now() - c.at < CACHE_MS) return c.items;
  const items = (await TrainedAnswerModel.find({ organizationId: orgId, enabled: true }).select('+vectors question variations answer mode channels keywords embeddingModel').lean()) as unknown as TrainedLite[];
  cache.set(orgId, { at: Date.now(), items });
  return items;
};

/** Texts that represent one trained answer: the question and its variations. */
export const textsOf = (t: { question: string; variations?: string[] }) => [t.question, ...(t.variations ?? [])].map((s) => s.trim()).filter(Boolean).slice(0, 30);

/** Stores AI vectors for a trained answer. Quietly does nothing when no AI key is connected (word matching still works). */
export const embedTrained = async (orgId: string, ids: string[]) => {
  if (!ids.length) return 0;
  const docs = await TrainedAnswerModel.find({ organizationId: orgId, _id: { $in: ids } }).select('question variations').lean();
  const texts = docs.flatMap((d) => textsOf(d));
  if (!texts.length) return 0;
  try {
    const { vectors, model } = await embed(orgId, texts);
    let i = 0;
    for (const d of docs) {
      const own = textsOf(d);
      await TrainedAnswerModel.updateOne({ _id: d._id }, { $set: { vectors: own.map((text) => ({ text, v: vectors[i++]! })), embeddingModel: model, embeddedAt: new Date() } });
    }
    forgetTrained(orgId);
    return docs.length;
  } catch (err) {
    if ((err as { code?: string }).code !== 'INTEGRATION_NOT_CONFIGURED') logger.warn({ err, orgId }, 'Trained answers: embedding failed, word matching only');
    return 0;
  }
};

/**
 * Ranked trained answers for a message on a channel. Never throws: without an AI key (or if the AI call fails) it uses word matching only.
 */
export const matchTrained = async (orgId: string, text: string, channel: 'whatsapp' | 'email' | 'assistant' = 'whatsapp', opts: { semantic?: boolean } = {}): Promise<{ best: TrainedMatch | null; related: TrainedMatch[] }> => {
  const message = text.trim().slice(0, 2000);
  const all = (await load(orgId)).filter((t) => channel === 'assistant' || t.channels.includes(channel));
  if (!message || !all.length) return { best: null, related: [] };
  const lower = message.toLowerCase();
  let qv: number[] | null = null;
  if (opts.semantic !== false && all.some((t) => t.vectors?.length)) {
    try { qv = (await embed(orgId, [message])).vectors[0] ?? null; } catch (err) { logger.debug({ err }, 'Trained answers: semantic match skipped'); }
  }
  const scored: TrainedMatch[] = all.map((t) => {
    let best: Omit<TrainedMatch, 'answer' | 'strong'> = { score: 0, method: 'words', matchedText: t.question };
    for (const s of textsOf(t)) {
      const w = wordScore(message, s);
      if (w > best.score) best = { score: w, method: 'words', matchedText: s };
    }
    if (qv) for (const vec of t.vectors ?? []) {
      const c = cosine(qv, vec.v);
      if (c > best.score) best = { score: c, method: 'meaning', matchedText: vec.text };
    }
    if (t.keywords.length && t.keywords.every((k) => lower.includes(k.toLowerCase())) && best.score < 0.95) best = { score: 0.95, method: 'keywords', matchedText: t.keywords.join(' + ') };
    const strong = best.method === 'meaning' ? best.score >= SEMANTIC_STRONG : best.score >= LEXICAL_STRONG;
    return { answer: t, ...best, score: Math.round(best.score * 1000) / 1000, strong };
  }).sort((a, b) => b.score - a.score);
  const related = scored.filter((m) => (m.method === 'meaning' ? m.score >= SEMANTIC_RELATED : m.score >= LEXICAL_RELATED)).slice(0, 4);
  const top = related[0];
  return { best: top?.strong ? top : null, related };
};

/** Should this match be sent word for word, without the AI? */
export const sendAsIs = (m: TrainedMatch | null, message: string) => !!m && m.strong && m.answer.mode === 'exact' && message.trim().length <= EXACT_MAX_CHARS;

export const bumpStats = (id: unknown, sent: boolean) =>
  TrainedAnswerModel.updateOne({ _id: id }, { $inc: { 'stats.matched': 1, ...(sent ? { 'stats.sent': 1 } : {}) }, $set: { 'stats.lastMatchedAt': new Date() } }).catch(() => undefined);

/** Trained answers whose "meaning" vectors were made with another model than the one in use now. */
export const staleTrained = async (orgId: string) => {
  const ecfg = await tryResolveAiConfig(orgId, 'embed');
  if (!ecfg) return 0;
  return TrainedAnswerModel.countDocuments({ organizationId: orgId, embeddedAt: { $exists: true }, embeddingModel: { $ne: ecfg.embeddingModel } });
};

/** Re-makes vectors for answers that were never embedded or were embedded with another model. */
export const relearnTrained = async (orgId: string) => {
  const ecfg = await tryResolveAiConfig(orgId, 'embed');
  if (!ecfg) return 0;
  const ids = (await TrainedAnswerModel.find({ organizationId: orgId, $or: [{ embeddedAt: { $exists: false } }, { embeddingModel: { $ne: ecfg.embeddingModel } }] }).select('_id').limit(2000).lean()).map((d) => String(d._id));
  let done = 0;
  for (let i = 0; i < ids.length; i += 50) done += await embedTrained(orgId, ids.slice(i, i + 50));
  return done;
};

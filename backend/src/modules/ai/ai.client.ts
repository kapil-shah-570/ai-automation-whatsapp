import { publicFetchInit } from '../../common/utils/safe-net';
import { httpJson } from '../../common/utils/http';
import { AppError, IntegrationNotConfigured } from '../../common/errors';
import { aiAllowPrivateUrls, env } from '../../config/env';
import { logger } from '../../common/logger';
import { getIntegration, logIntegration, markIntegrationError } from '../integrations/integrations.service';
import { OrganizationModel } from '../organizations/organization.model';
import { notify } from '../notifications/notifications.service';
import { AI_PROVIDERS, AUTO_ORDER, currentGeminiModel, grokLimits, PROMPT_JSON_PROVIDERS, PROVIDER_INFO, SLOW_PROVIDERS, type AiChoice, type AiProvider, type AiPurpose } from './ai-providers';

export type { AiProvider, AiPurpose, AiChoice } from './ai-providers';

export interface AiConfig {
  provider: AiProvider; apiKey: string; organization?: string; chatModel: string; embeddingModel: string; transcriptionModel: string; baseUrl: string;
  source: 'integration' | 'platform';
}
export class AiProviderError extends AppError {
  /** modelGone: the chosen model does not exist (any more) at this provider. quota: the account has no credits or hit its plan limit (waiting a few seconds will not help). */
  constructor(message: string, public readonly retryable: boolean, public readonly authError = false, public readonly quota = false, public readonly modelGone = false) { super(502, 'AI_PROVIDER_ERROR', message); }
}

/** The account ran out of credits or quota (OpenAI "insufficient_quota", Gemini "RESOURCE_EXHAUSTED" quota, Llama billing). */
export const isQuotaError = (status: number, data: unknown, msg: string) => {
  const code = String(((Array.isArray(data) ? data[0] : data) as { error?: { code?: unknown; status?: unknown; type?: unknown } } | undefined)?.error?.code ?? '');
  return code === 'insufficient_quota' || /no credits|any credits|available credits|spending limit|insufficient[_ ]quota|exceeded your current quota|credit balance|billing|out of credits|quota exceeded|exceeded.*quota/i.test(msg) || (status === 402);
};

/**
 * Providers that just failed for a lasting reason (no credits, key rejected) are skipped for a while when another
 * AI is connected, so replies and knowledge keep working on the other one. Kept in memory: a restart retries at once.
 */
const unusableUntil = new Map<string, number>();
const SKIP_MS = 30 * 60_000;
// Keyed by the key's last characters too, so pasting a new key (or a topped-up one under a new key) is tried at once.
const skipKey = (orgId: string, c: AiConfig) => `${orgId}|${c.provider}|${c.apiKey.slice(-6)}`;
const skip = (key: string) => { if (unusableUntil.size > 5000) unusableUntil.clear(); unusableUntil.set(key, Date.now() + SKIP_MS); };
const markUnusable = (orgId: string, c: AiConfig) => skip(skipKey(orgId, c));
/** A model the provider has removed. Only that model is skipped, so choosing another one works at once. */
const modelKey = (orgId: string, c: AiConfig) => `${skipKey(orgId, c)}|${c.baseUrl}|${c.chatModel}`;
const skipped = (key: string) => (unusableUntil.get(key) ?? 0) > Date.now();
const isUnusable = (orgId: string, c: AiConfig, purpose: AiPurpose) => skipped(skipKey(orgId, c)) || (usesChatModel(purpose) && skipped(modelKey(orgId, c)));
const usesChatModel = (purpose: AiPurpose) => purpose !== 'embed' && purpose !== 'transcribe';
/** Forget skipped providers (after a key is changed, and in tests). */
export const resetUnusableAi = (orgId?: string) => { if (!orgId) unusableUntil.clear(); else for (const k of [...unusableUntil.keys()]) if (k.startsWith(`${orgId}|`)) unusableUntil.delete(k); };

type StoredCreds = { apiKey: string; organization?: string };
type StoredConfig = { chatModel?: string; embeddingModel?: string; transcriptionModel?: string; baseUrl?: string };

/** The organization's own key for one provider, or null when it has not connected it. */
const fromIntegration = async (orgId: string, provider: AiProvider): Promise<AiConfig | null> => {
  try {
    const i = await getIntegration<StoredCreds, StoredConfig>(orgId, provider);
    const d = PROVIDER_INFO[provider].platform();
    const current = (m: string) => (provider === 'gemini' ? currentGeminiModel(m) : m);
    return {
      // Ollama needs no key; a placeholder keeps the rest of the code (and the "skip broken AI" cache) simple.
      provider, apiKey: i.credentials.apiKey || (provider === 'ollama' ? 'ollama' : ''), organization: i.credentials.organization, source: 'integration',
      chatModel: current(i.config.chatModel || d.chatModel), embeddingModel: i.config.embeddingModel || d.embeddingModel, transcriptionModel: current(i.config.transcriptionModel || d.transcriptionModel),
      baseUrl: ((provider === 'gemini' ? '' : i.config.baseUrl) || PROVIDER_INFO[provider].baseUrl).replace(/\/$/, ''),
    };
  } catch (err) {
    if ((err as AppError).code === 'INTEGRATION_NOT_CONFIGURED') return null;
    throw err;
  }
};

/** The platform's key for one provider (server .env), or null when it is not set. */
const fromPlatform = (provider: AiProvider): AiConfig | null => {
  const p = PROVIDER_INFO[provider].platform();
  return p.apiKey ? { provider, ...p, baseUrl: p.baseUrl.replace(/\/$/, ''), source: 'platform' } : null;
};

/** Which provider the organization chose for this job ("auto" when none). Customer replies can use their own choice. */
const preferenceFor = async (orgId: string, purpose: AiPurpose): Promise<AiChoice> => {
  const org = await OrganizationModel.findById(orgId).select('settings.ai.provider settings.ai.replyProvider').lean();
  const ai = (org?.settings as { ai?: { provider?: AiChoice; replyProvider?: AiChoice } } | undefined)?.ai;
  const general = ai?.provider && ai.provider !== 'auto' ? ai.provider : env.AI_PROVIDER;
  if (purpose === 'reply' && ai?.replyProvider && ai.replyProvider !== 'auto') return ai.replyProvider;
  return general;
};

/**
 * Picks the AI for a job. The chosen provider is tried first (own key, then platform key); otherwise the organization's
 * own keys come before platform keys, in AUTO_ORDER. Providers that cannot do the job (Meta AI has no embeddings) are skipped.
 * Keys are never exposed to clients.
 */
/** Every AI that can do the job, in the order they are tried (chosen provider, own keys, platform keys). */
const candidatesFor = async (orgId: string, purpose: AiPurpose) => {
  const able = AUTO_ORDER.filter((p) => PROVIDER_INFO[p].can[purpose]);
  const pref = await preferenceFor(orgId, purpose);
  const candidates: AiConfig[] = [];
  const add = (c: AiConfig | null) => { if (c && !candidates.some((x) => x.provider === c.provider)) candidates.push(c); };
  // Grok's speech to text does not list Nepali: voice notes go to OpenAI or Gemini first when one is connected.
  if (pref !== 'auto' && able.includes(pref) && !(purpose === 'transcribe' && pref === 'grok')) add((await fromIntegration(orgId, pref)) ?? fromPlatform(pref));
  for (const p of able) add(await fromIntegration(orgId, p));
  for (const p of able) add(fromPlatform(p));
  return { candidates, able };
};

export const resolveAiConfig = async (orgId: string, purpose: AiPurpose = 'chat'): Promise<AiConfig> => {
  const { candidates, able } = await candidatesFor(orgId, purpose);
  // A provider that just ran out of credits (or had its key rejected) is used only if nothing else is connected.
  const usable = candidates.find((c) => !isUnusable(orgId, c, purpose)) ?? candidates[0];
  if (usable) return usable;
  const needs = purpose === 'embed' ? 'OpenAI, Gemini or Ollama (for knowledge search)' : purpose === 'transcribe' ? 'OpenAI, Gemini or Grok (for voice messages)' : 'An AI (OpenAI, Gemini, Grok, Meta AI, Ollama or another OpenAI-compatible AI)';
  throw IntegrationNotConfigured(needs, { providers: able });
};

/** Same as resolveAiConfig, but null instead of an error when nothing can do the job. */
export const tryResolveAiConfig = (orgId: string, purpose: AiPurpose) =>
  resolveAiConfig(orgId, purpose).catch((err: AppError) => { if (err.code === 'INTEGRATION_NOT_CONFIGURED') return null; throw err; });

const label = (cfg: AiConfig) => PROVIDER_INFO[cfg.provider].label;
/** Gemini sometimes wraps errors in an array. */
const errorText = (data: unknown, status: number) => {
  const d = (Array.isArray(data) ? data[0] : data) as { error?: { message?: string } | string; detail?: string } | undefined;
  return (typeof d?.error === 'string' ? d.error : d?.error?.message) ?? d?.detail ?? `HTTP ${status}`;
};

const fail = async (orgId: string, cfg: AiConfig, path: string, status: number, data: unknown): Promise<never> => {
  const msg = errorText(data, status);
  // Grok reports a wrong key as 400 and an account without credit as 403.
  const grok = cfg.provider === 'grok';
  const denied = status === 401 || status === 403 || (grok && status === 400 && /incorrect api key/i.test(msg));
  const quota = (!denied || grok) && isQuotaError(status, data, msg);
  const auth = denied && !quota;
  if (auth && cfg.source === 'integration') await markIntegrationError(orgId, cfg.provider, msg);
  if (auth || quota) markUnusable(orgId, cfg);
  await logIntegration(orgId, cfg.provider, path, false, msg);
  if (quota) {
    throw new AiProviderError(`${label(cfg)} has no credits left (${msg.replace(/\s*Add credits.*$/i, '').trim()}). Add credits to that account, or connect another AI such as Gemini (it has a free tier) on the Connections page.`, false, false, true);
  }
  throw new AiProviderError(`${label(cfg)}: ${msg}`, status === 429 || status >= 500, auth, false, status === 404);
};

const call = async <T>(orgId: string, cfg: AiConfig, path: string, body: unknown, timeoutMs = 60_000) => {
  const isForm = body instanceof FormData;
  // multipart bodies (audio upload) set their own Content-Type with the boundary
  const headers: Record<string, string> = { Authorization: `Bearer ${cfg.apiKey}`, ...(isForm ? {} : { 'Content-Type': 'application/json' }) };
  if (cfg.organization && cfg.provider === 'openai') headers['OpenAI-Organization'] = cfg.organization;
  // An address the organization typed in (Ollama, "Other AI") must not reach this server's private network.
  const r = await httpJson<T>(`${cfg.baseUrl}${path}`, { ...(cfg.source === 'integration' ? publicFetchInit(aiAllowPrivateUrls) : {}), method: 'POST', headers, body: isForm ? body : JSON.stringify(body), timeoutMs }).catch((e: Error) => {
    throw new AiProviderError(`${label(cfg)} request failed: ${e.message}`, true);
  });
  if (!r.ok) await fail(orgId, cfg, path, r.status, r.data);
  return r.data as T;
};

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }
/** Multimodal content (vision): text parts plus images given as https or data: URLs. */
export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } };
export interface ChatInput { role: 'system' | 'user' | 'assistant'; content: string | ContentPart[] }
export interface ChatResult { content: string; model: string; provider: AiProvider; usage: { promptTokens: number; completionTokens: number } }
export interface ChatOpts { json?: boolean; temperature?: number; maxTokens?: number; cfg?: AiConfig; purpose?: AiPurpose }

/** Gemini 2.5+ "thinks" before answering and that counts against max_tokens, so keep thinking short and leave room. */
const isThinkingGemini = (model: string) => /gemini-(2\.5|[3-9])/.test(model);

const JSON_ONLY = '\n\nRespond with one valid JSON object only: no markdown, no text before or after it.';

/** No further AI is tried after this long, so a job ends before its queue's time limit. */
const FALLBACK_BUDGET_MS = 90_000;

/** Tells the team once a day that the chosen model was removed by its provider: replies keep working on another AI meanwhile. */
const reportGoneModel = async (orgId: string, c: AiConfig) => {
  skip(modelKey(orgId, c));
  if (c.source !== 'integration') return;
  await notify({
    organizationId: orgId, category: 'integrations', severity: 'warning', permission: 'integrations:manage',
    title: `${label(c)}: the AI model "${c.chatModel}" no longer exists`, body: 'Choose another model for this AI on the Connections page, or choose another AI in AI setup. Until then another connected AI is used when there is one.',
    link: '/integrations', dedupeKey: `ai-model-gone-${c.provider}-${c.chatModel}-${new Date().toISOString().slice(0, 10)}`,
  });
};

/**
 * Runs a job on one AI; if that AI has no credits or its key is rejected, runs it on the other connected AIs, one after
 * another, until one works. With switchOnOutage, a temporary failure (provider down, timeout, rate limit, broken JSON) or
 * a retired model also moves on at once, so a customer is not left waiting for a retry. Not for embeddings: vectors from
 * another model cannot be compared with the stored ones.
 */
const withFallback = async <T>(orgId: string, purpose: AiPurpose, first: AiConfig, run: (c: AiConfig) => Promise<T>, switchOnOutage = false): Promise<T> => {
  const started = Date.now();
  const tried = new Set<AiProvider>();
  let cfg = first;
  /** An AI that is only down for now: when nothing else works, the queue should try again later. */
  let temporary: AiProviderError | undefined;
  for (;;) {
    try {
      return await run(cfg);
    } catch (err) {
      if (!(err instanceof AiProviderError)) throw err;
      tried.add(cfg.provider);
      if (err.retryable) temporary ??= err;
      if (err.modelGone && usesChatModel(purpose)) await reportGoneModel(orgId, cfg);
      const moveOn = err.quota || err.authError || (switchOnOutage && purpose !== 'embed' && (err.retryable || err.modelGone));
      if (!moveOn || Date.now() - started > FALLBACK_BUDGET_MS) throw temporary ?? err;
      const { candidates } = await candidatesFor(orgId, purpose).catch(() => ({ candidates: [] as AiConfig[] }));
      const next = candidates.find((c) => !tried.has(c.provider) && !isUnusable(orgId, c, purpose));
      if (!next) throw temporary ?? err;
      logger.warn({ orgId, purpose, from: cfg.provider, to: next.provider, err: err.message }, 'AI provider failed; trying the next connected AI');
      cfg = next;
    }
  }
};

export const chat = async (orgId: string, messages: ChatInput[], opts: ChatOpts = {}): Promise<ChatResult> => {
  const hasImage = messages.some((m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url'));
  const purpose = opts.purpose ?? (hasImage ? 'vision' : 'chat');
  return withFallback(orgId, purpose, opts.cfg ?? (await resolveAiConfig(orgId, purpose)), (cfg) => chatWith(orgId, messages, opts, cfg), !opts.cfg);
};

const chatWith = async (orgId: string, messages: ChatInput[], opts: ChatOpts, cfg: AiConfig): Promise<ChatResult> => {
  const maxTokens = opts.maxTokens ?? 800;
  const body: Record<string, unknown> = { model: cfg.chatModel, messages, temperature: opts.temperature ?? 0.2, max_tokens: maxTokens };
  if (opts.json) {
    // Meta's Llama API (and many OpenAI-compatible hosts) have no plain JSON mode: ask for JSON in the instructions and parse it out (see parseJson).
    if (PROMPT_JSON_PROVIDERS.includes(cfg.provider)) {
      const i = messages.findIndex((m) => m.role === 'system' && typeof m.content === 'string');
      body.messages = i >= 0 ? messages.map((m, j) => (j === i ? { ...m, content: `${m.content as string}${JSON_ONLY}` } : m)) : [{ role: 'system', content: JSON_ONLY.trim() }, ...messages];
    } else body.response_format = { type: 'json_object' };
  }
  if (cfg.provider === 'gemini' && isThinkingGemini(cfg.chatModel)) { body.reasoning_effort = 'low'; body.max_tokens = maxTokens + 1500; }
  if (cfg.provider === 'grok') { delete body.max_tokens; Object.assign(body, grokLimits(cfg.chatModel, maxTokens)); }
  const data = await call<{ model?: string; choices?: { message?: { content?: string | null } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } }>(orgId, cfg, '/chat/completions', body, SLOW_PROVIDERS.includes(cfg.provider) ? 180_000 : 60_000);
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new AiProviderError(`${label(cfg)} returned an empty response`, true);
  return { content, model: data.model || cfg.chatModel, provider: cfg.provider, usage: { promptTokens: data.usage?.prompt_tokens ?? 0, completionTokens: data.usage?.completion_tokens ?? 0 } };
};

/** The JSON object in a model's answer, also when it is wrapped in ```json fences or a sentence. */
export const parseJson = <T>(text: string): T => {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(t) as T; } catch { /* fall through */ }
  const a = t.indexOf('{'); const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1)) as T;
  throw new SyntaxError('no JSON object');
};

/** Chat expecting a JSON object; throws if the model returns invalid JSON. */
export const chatJson = async <T>(orgId: string, messages: ChatInput[], opts: ChatOpts = {}) => {
  const hasImage = messages.some((m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url'));
  const purpose = opts.purpose ?? (hasImage ? 'vision' : 'chat');
  const o = { ...opts, json: true };
  // Parsing happens inside the fallback, so an AI that answers with broken JSON is replaced by the next one.
  return withFallback(orgId, purpose, opts.cfg ?? (await resolveAiConfig(orgId, purpose)), async (cfg) => {
    const r = await chatWith(orgId, messages, o, cfg);
    try { return { ...r, data: parseJson<T>(r.content) }; } catch { throw new AiProviderError(`${label(cfg)} returned malformed JSON`, true); }
  }, !opts.cfg);
};

/** Gemini reads audio through its own API (its OpenAI-compatible endpoint has no speech-to-text). */
const transcribeGemini = async (orgId: string, c: AiConfig, audio: Buffer, mimeType: string) => {
  const path = `/models/${encodeURIComponent(c.transcriptionModel)}:generateContent`;
  const r = await httpJson<{ candidates?: { content?: { parts?: { text?: string }[] } }[] }>(`https://generativelanguage.googleapis.com/v1beta${path}`, {
    method: 'POST', timeoutMs: 120_000,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': c.apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [
        { text: 'Transcribe this voice message word for word, in the language that is spoken (keep romanized or mixed-language speech as it is). Return only the transcript. If there is no speech, return nothing.' },
        { inline_data: { mime_type: (mimeType || 'audio/ogg').split(';')[0]!.trim(), data: audio.toString('base64') } },
      ] }],
      generationConfig: { temperature: 0 },
    }),
  }).catch((e: Error) => { throw new AiProviderError(`Google Gemini request failed: ${e.message}`, true); });
  if (!r.ok) await fail(orgId, c, path, r.status, r.data);
  return (r.data?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
};

/** Speech to text (voice notes). Returns the transcript in the speaker's own language. */
export const transcribe = async (orgId: string, audio: Buffer, filename: string, mimeType: string, cfg?: AiConfig): Promise<{ text: string; model: string; language?: string }> => {
  const c = cfg ?? (await resolveAiConfig(orgId, 'transcribe'));
  if (c.provider === 'gemini') return { text: await transcribeGemini(orgId, c, audio, mimeType), model: c.transcriptionModel };
  const form = new FormData();
  if (c.provider === 'grok') {
    // xAI wants the file as the last field; the language is detected.
    form.append('model', c.transcriptionModel);
    form.append('file', new Blob([new Uint8Array(audio)], { type: mimeType || 'audio/ogg' }), filename);
    const data = await call<{ text?: string }>(orgId, c, '/stt', form, 120_000);
    return { text: String(data.text ?? '').trim(), model: c.transcriptionModel };
  }
  form.append('file', new Blob([new Uint8Array(audio)], { type: mimeType || 'audio/ogg' }), filename);
  form.append('model', c.transcriptionModel);
  form.append('response_format', 'json');
  const data = await call<{ text?: string; language?: string }>(orgId, c, '/audio/transcriptions', form, 120_000);
  return { text: String(data.text ?? '').trim(), model: c.transcriptionModel, language: data.language };
};

/** One reply looks up the same text several times (knowledge, trained answers, past chats): reuse its vector briefly. */
const embedCache = new Map<string, { at: number; v: number[] }>();
const EMBED_TTL = 10 * 60_000;

export const embed = async (orgId: string, inputs: string[], cfg?: AiConfig): Promise<{ vectors: number[][]; tokens: number; model: string }> =>
  withFallback(orgId, 'embed', cfg ?? (await resolveAiConfig(orgId, 'embed')), (c) => embedWith(orgId, inputs, c));

const embedWith = async (orgId: string, inputs: string[], c: AiConfig): Promise<{ vectors: number[][]; tokens: number; model: string }> => {
  const key = inputs.length === 1 ? `${c.provider}|${c.embeddingModel}|${inputs[0]}` : '';
  const hit = key ? embedCache.get(key) : undefined;
  if (hit && Date.now() - hit.at < EMBED_TTL) return { vectors: [hit.v], tokens: 0, model: c.embeddingModel };
  const out: number[][] = [];
  let tokens = 0;
  for (let i = 0; i < inputs.length; i += 96) {
    const batch = inputs.slice(i, i + 96);
    const data = await call<{ data: { index: number; embedding: number[] }[]; usage?: { total_tokens: number } }>(orgId, c, '/embeddings', { model: c.embeddingModel, input: batch });
    data.data.sort((a, b) => a.index - b.index).forEach((d) => out.push(d.embedding));
    tokens += data.usage?.total_tokens ?? 0;
  }
  if (key && out[0]) {
    if (embedCache.size >= 500) embedCache.delete(embedCache.keys().next().value!);
    embedCache.set(key, { at: Date.now(), v: out[0] });
  }
  return { vectors: out, tokens, model: c.embeddingModel };
};

/** Similarity of two vectors. Vectors from different models (different lengths) never match. */
export const cosine = (a: number[], b: number[]) => {
  if (a.length !== b.length) return 0;
  let dot = 0; let na = 0; let nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
};

const PURPOSES: AiPurpose[] = ['reply', 'chat', 'vision', 'embed', 'transcribe'];

/** Which AI does each job for this organization right now (for the settings page). Never includes keys. */
export const aiOverview = async (orgId: string) => {
  const jobs = Object.fromEntries(await Promise.all(PURPOSES.map(async (p) => {
    const c = await tryResolveAiConfig(orgId, p);
    return [p, c ? { provider: c.provider, label: label(c), model: p === 'embed' ? c.embeddingModel : p === 'transcribe' ? c.transcriptionModel : c.chatModel, source: c.source } : null];
  }))) as Record<AiPurpose, { provider: AiProvider; label: string; model: string; source: 'integration' | 'platform' } | null>;
  const available = (await Promise.all(AI_PROVIDERS.map(async (p) => ((await fromIntegration(orgId, p)) ? { provider: p, source: 'integration' as const } : fromPlatform(p) ? { provider: p, source: 'platform' as const } : null)))).filter(Boolean);
  return { jobs, available };
};

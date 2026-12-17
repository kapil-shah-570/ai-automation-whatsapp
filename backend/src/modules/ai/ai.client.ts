import { env } from '../../config/env';
import { httpJson } from '../../common/utils/http';
import { AppError, IntegrationNotConfigured } from '../../common/errors';
import { getIntegration, logIntegration, markIntegrationError } from '../integrations/integrations.service';

export interface AiConfig { apiKey: string; organization?: string; chatModel: string; embeddingModel: string; transcriptionModel: string; baseUrl: string; source: 'integration' | 'platform' }
export class AiProviderError extends AppError {
  constructor(message: string, public readonly retryable: boolean, public readonly authError = false) { super(502, 'AI_PROVIDER_ERROR', message); }
}

/** Org's own OpenAI integration first; platform key (server env) as fallback. Never exposed to clients. */
export const resolveAiConfig = async (orgId: string): Promise<AiConfig> => {
  try {
    const i = await getIntegration<{ apiKey: string; organization?: string }, { chatModel?: string; embeddingModel?: string; transcriptionModel?: string; baseUrl?: string }>(orgId, 'openai');
    return {
      apiKey: i.credentials.apiKey, organization: i.credentials.organization, chatModel: i.config.chatModel || env.OPENAI_CHAT_MODEL, embeddingModel: i.config.embeddingModel || env.OPENAI_EMBEDDING_MODEL,
      transcriptionModel: i.config.transcriptionModel || env.OPENAI_TRANSCRIPTION_MODEL, baseUrl: (i.config.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, ''), source: 'integration',
    };
  } catch (err) {
    if (env.OPENAI_API_KEY) return { apiKey: env.OPENAI_API_KEY, chatModel: env.OPENAI_CHAT_MODEL, embeddingModel: env.OPENAI_EMBEDDING_MODEL, transcriptionModel: env.OPENAI_TRANSCRIPTION_MODEL, baseUrl: 'https://api.openai.com/v1', source: 'platform' };
    if ((err as AppError).code === 'INTEGRATION_NOT_CONFIGURED') throw IntegrationNotConfigured('OpenAI', { providers: ['openai'] });
    throw err;
  }
};

const call = async <T>(orgId: string, cfg: AiConfig, path: string, body: unknown, timeoutMs = 60_000) => {
  const isForm = body instanceof FormData;
  // multipart bodies (audio upload) set their own Content-Type with the boundary
  const headers: Record<string, string> = { Authorization: `Bearer ${cfg.apiKey}`, ...(isForm ? {} : { 'Content-Type': 'application/json' }) };
  if (cfg.organization) headers['OpenAI-Organization'] = cfg.organization;
  const r = await httpJson<T & { error?: { message?: string; code?: string } }>(`${cfg.baseUrl}${path}`, { method: 'POST', headers, body: isForm ? body : JSON.stringify(body), timeoutMs }).catch((e: Error) => {
    throw new AiProviderError(`OpenAI request failed: ${e.message}`, true);
  });
  if (!r.ok) {
    const msg = r.data?.error?.message ?? `HTTP ${r.status}`;
    const auth = r.status === 401 || r.status === 403;
    if (auth && cfg.source === 'integration') await markIntegrationError(orgId, 'openai', msg);
    await logIntegration(orgId, 'openai', path, false, msg);
    throw new AiProviderError(`OpenAI: ${msg}`, r.status === 429 || r.status >= 500, auth);
  }
  return r.data as T;
};

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }
/** Multimodal content (vision): text parts plus images given as https or data: URLs. */
export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } };
export interface ChatInput { role: 'system' | 'user' | 'assistant'; content: string | ContentPart[] }
export interface ChatResult { content: string; model: string; usage: { promptTokens: number; completionTokens: number } }

export const chat = async (orgId: string, messages: ChatInput[], opts: { json?: boolean; temperature?: number; maxTokens?: number; cfg?: AiConfig } = {}): Promise<ChatResult> => {
  const cfg = opts.cfg ?? (await resolveAiConfig(orgId));
  const data = await call<{ model: string; choices: { message: { content: string | null } }[]; usage?: { prompt_tokens: number; completion_tokens: number } }>(orgId, cfg, '/chat/completions', {
    model: cfg.chatModel, messages, temperature: opts.temperature ?? 0.2, max_tokens: opts.maxTokens ?? 800,
    ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
  });
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new AiProviderError('OpenAI returned an empty response', true);
  return { content, model: data.model, usage: { promptTokens: data.usage?.prompt_tokens ?? 0, completionTokens: data.usage?.completion_tokens ?? 0 } };
};

/** Chat expecting a JSON object; throws if the model returns invalid JSON. */
export const chatJson = async <T>(orgId: string, messages: ChatInput[], opts: Parameters<typeof chat>[2] = {}) => {
  const r = await chat(orgId, messages, { ...opts, json: true });
  try { return { ...r, data: JSON.parse(r.content) as T }; } catch { throw new AiProviderError('AI returned malformed JSON', true); }
};

/** Speech to text (voice notes). Returns the transcript in the speaker's own language. */
export const transcribe = async (orgId: string, audio: Buffer, filename: string, mimeType: string, cfg?: AiConfig): Promise<{ text: string; model: string; language?: string }> => {
  const c = cfg ?? (await resolveAiConfig(orgId));
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(audio)], { type: mimeType || 'audio/ogg' }), filename);
  form.append('model', c.transcriptionModel);
  form.append('response_format', 'json');
  const data = await call<{ text?: string; language?: string }>(orgId, c, '/audio/transcriptions', form, 120_000);
  return { text: String(data.text ?? '').trim(), model: c.transcriptionModel, language: data.language };
};

export const embed = async (orgId: string, inputs: string[], cfg?: AiConfig): Promise<{ vectors: number[][]; tokens: number; model: string }> => {
  const c = cfg ?? (await resolveAiConfig(orgId));
  const out: number[][] = [];
  let tokens = 0;
  for (let i = 0; i < inputs.length; i += 96) {
    const batch = inputs.slice(i, i + 96);
    const data = await call<{ data: { index: number; embedding: number[] }[]; usage?: { total_tokens: number } }>(orgId, c, '/embeddings', { model: c.embeddingModel, input: batch });
    data.data.sort((a, b) => a.index - b.index).forEach((d) => out.push(d.embedding));
    tokens += data.usage?.total_tokens ?? 0;
  }
  return { vectors: out, tokens, model: c.embeddingModel };
};

export const cosine = (a: number[], b: number[]) => {
  let dot = 0; let na = 0; let nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
};

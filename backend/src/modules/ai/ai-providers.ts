import { env } from '../../config/env';

/** AI services an organization can connect. Each one can do some of the AI jobs. */
export const AI_PROVIDERS = ['openai', 'gemini', 'grok', 'meta_ai', 'ollama', 'openai_compatible'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];
/** What an organization (or the platform) prefers: a specific provider, or "auto" = first one available. */
export const AI_CHOICES = ['auto', ...AI_PROVIDERS] as const;
export type AiChoice = (typeof AI_CHOICES)[number];

/**
 * The AI jobs:
 * - chat: writing (drafts, marketing copy, summaries, suggestions)
 * - reply: answering customers (WhatsApp and email auto-reply); may use a different provider than chat
 * - vision: reading photos customers send
 * - embed: "meaning" vectors for knowledge search and trained answers
 * - transcribe: voice notes to text
 */
export type AiPurpose = 'chat' | 'reply' | 'vision' | 'embed' | 'transcribe';

export interface ProviderInfo {
  label: string;
  baseUrl: string;
  can: Record<AiPurpose, boolean>;
  /** Room for a whole (small) knowledge base in one question: read completely when there is no search by meaning. */
  readsWholeKnowledge?: boolean;
  /** Platform key and default models from the server's .env. */
  platform: () => { apiKey: string; chatModel: string; embeddingModel: string; transcriptionModel: string; baseUrl: string };
}

export const GROK_BASE_URL = 'https://api.grok.com/v1';

export const PROVIDER_INFO: Record<AiProvider, ProviderInfo> = {
  openai: {
    label: 'OpenAI', baseUrl: 'https://api.openai.com/v1',
    can: { chat: true, reply: true, vision: true, embed: true, transcribe: true },
    platform: () => ({ apiKey: env.OPENAI_API_KEY, chatModel: env.OPENAI_CHAT_MODEL, embeddingModel: env.OPENAI_EMBEDDING_MODEL, transcriptionModel: env.OPENAI_TRANSCRIPTION_MODEL, baseUrl: 'https://api.openai.com/v1' }),
  },
  gemini: {
    // Google's OpenAI-compatible endpoint (chat, images, embeddings). Voice uses Gemini's own API.
    label: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    can: { chat: true, reply: true, vision: true, embed: true, transcribe: true },
    platform: () => ({ apiKey: env.GEMINI_API_KEY, chatModel: currentGeminiModel(env.GEMINI_CHAT_MODEL), embeddingModel: env.GEMINI_EMBEDDING_MODEL, transcriptionModel: currentGeminiModel(env.GEMINI_TRANSCRIPTION_MODEL), baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' }),
  },
  grok: {
    // xAI's OpenAI-compatible API. No embedding model is offered; speech to text has its own address (/stt).
    label: 'Grok (xAI)', baseUrl: GROK_BASE_URL,
    can: { chat: true, reply: true, vision: true, embed: false, transcribe: true }, readsWholeKnowledge: true,
    platform: () => ({ apiKey: env.XAI_API_KEY, chatModel: env.XAI_CHAT_MODEL, embeddingModel: '', transcriptionModel: 'grok-voice-transcribe-2.0', baseUrl: GROK_BASE_URL }),
  },
  meta_ai: {
    // Meta's Llama API, OpenAI-compatible. Llama 4 reads images; there is no embedding or speech model.
    label: 'Meta AI (Llama)', baseUrl: 'https://api.llama.com/compat/v1',
    can: { chat: true, reply: true, vision: true, embed: false, transcribe: false },
    platform: () => ({ apiKey: env.META_AI_API_KEY, chatModel: env.META_AI_CHAT_MODEL, embeddingModel: '', transcriptionModel: '', baseUrl: env.META_AI_BASE_URL }),
  },
  ollama: {
    // Open models (Llama, Qwen, Mistral, Gemma…) on your own computer or server through Ollama's OpenAI-compatible API.
    // No key and no cost per message. Embeddings with e.g. nomic-embed-text; no speech model; photos stay with other AIs.
    label: 'Ollama (your own server)', baseUrl: 'http://localhost:11434/v1',
    can: { chat: true, reply: true, vision: false, embed: true, transcribe: false },
    // Ollama needs no key: a placeholder marks the platform's Ollama as available when OLLAMA_BASE_URL is set.
    platform: () => ({ apiKey: env.OLLAMA_BASE_URL ? 'ollama' : '', chatModel: env.OLLAMA_CHAT_MODEL, embeddingModel: env.OLLAMA_EMBEDDING_MODEL, transcriptionModel: '', baseUrl: env.OLLAMA_BASE_URL || 'http://localhost:11434/v1' }),
  },
  openai_compatible: {
    // Any service with an OpenAI-style API: Groq, OpenRouter, DeepSeek, Mistral, Together, Fireworks, a self-hosted vLLM…
    label: 'Other AI (OpenAI-compatible)', baseUrl: '',
    can: { chat: true, reply: true, vision: false, embed: false, transcribe: false },
    platform: () => ({ apiKey: '', chatModel: '', embeddingModel: '', transcriptionModel: '', baseUrl: '' }),
  },
};

/** Google closed the Gemini 1.x-2.5 models to new keys. Connections saved with one move to a current model by themselves. */
export const currentGeminiModel = (model: string) => {
  const old = /^gemini-(?:1\.5|2\.0|2\.5)-(pro|flash)(?:-lite)?$/.exec(model);
  return !old ? model : old[1] === 'pro' ? 'gemini-3.5-flash' : 'gemini-3.5-flash-lite';
};

/**
 * Length limits for Grok. It "thinks" before answering, for long by default: keep that short so customers get quick
 * replies. max_completion_tokens counts only the visible answer. The 4.20 models do not accept an effort setting.
 */
export const grokLimits = (model: string, maxTokens: number) => ({
  max_completion_tokens: maxTokens, ...(/^grok-(4\.[3-9](?!\d)|[5-9])/.test(model) ? { reasoning_effort: 'low' } : {}),
});

/** These answer JSON reliably only when asked in the instructions (no response_format support everywhere). */
export const PROMPT_JSON_PROVIDERS: AiProvider[] = ['meta_ai', 'openai_compatible'];
/** Local models can be slow on a small machine: allow longer before giving up. */
export const SLOW_PROVIDERS: AiProvider[] = ['ollama'];

/** Order tried in "auto": the most complete first. */
export const AUTO_ORDER: AiProvider[] = ['openai', 'gemini', 'grok', 'meta_ai', 'openai_compatible', 'ollama'];

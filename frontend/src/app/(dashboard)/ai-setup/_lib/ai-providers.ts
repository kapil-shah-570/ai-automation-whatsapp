import type { AiJob, AiProviderId } from '@/types/api';

/** The AIs a business can connect, with what each is good at. */
export const PROVIDERS: { id: AiProviderId; label: string; note: string }[] = [
  { id: 'openai', label: 'OpenAI', note: 'Does everything: replies, photos, voice notes and knowledge search.' },
  { id: 'gemini', label: 'Google Gemini', note: 'Does everything: replies, photos, voice notes and knowledge search.' },
  { id: 'grok', label: 'Grok (xAI)', note: 'Writes replies, reads photos and voice notes, and reads your whole knowledge when it is not too long. For a big knowledge base also connect Gemini, OpenAI or Ollama.' },
  { id: 'meta_ai', label: 'Meta AI (Llama)', note: 'Writes replies and reads photos. Knowledge search and voice need OpenAI or Gemini.' },
  { id: 'openai_compatible', label: 'Other AI (Groq, OpenRouter, DeepSeek…)', note: 'Writes replies with the model you choose. Knowledge search, photos and voice need OpenAI, Gemini or Ollama.' },
  { id: 'ollama', label: 'Ollama (your own server)', note: 'Free open models on your own server: writes replies and searches knowledge. Photos and voice need OpenAI or Gemini.' },
];

export const providerLabel = (id: AiProviderId) => PROVIDERS.find((p) => p.id === id)?.label ?? id;

export const JOB_LABEL: Record<AiJob, string> = {
  reply: 'Customer replies',
  chat: 'Writing & suggestions',
  vision: 'Reading photos',
  embed: 'Knowledge search',
  transcribe: 'Voice messages',
};

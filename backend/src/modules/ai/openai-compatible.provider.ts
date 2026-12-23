import { publicFetchInit } from '../../common/utils/safe-net';
import { aiAllowPrivateUrls } from '../../config/env';
import { z } from 'zod';
import { registerProvider, type ProviderPreset } from '../integrations/provider-registry';
import { httpJson } from '../../common/utils/http';

/** Popular services with an OpenAI-style API, to fill in the address with one click. */
const PRESETS: ProviderPreset[] = [
  { key: 'groq', label: 'Groq (very fast)', values: { baseUrl: 'https://api.groq.com/openai/v1', chatModel: 'llama-3.3-70b-versatile' }, note: 'Key from console.groq.com/keys.' },
  { key: 'openrouter', label: 'OpenRouter (hundreds of models)', values: { baseUrl: 'https://openrouter.ai/api/v1', chatModel: 'meta-llama/llama-3.3-70b-instruct' }, note: 'Key from openrouter.ai/keys. Model names look like "provider/model".' },
  { key: 'deepseek', label: 'DeepSeek', values: { baseUrl: 'https://api.deepseek.com/v1', chatModel: 'deepseek-chat' }, note: 'Key from platform.deepseek.com.' },
  { key: 'mistral', label: 'Mistral AI', values: { baseUrl: 'https://api.mistral.ai/v1', chatModel: 'mistral-small-latest' }, note: 'Key from console.mistral.ai.' },
  { key: 'together', label: 'Together AI', values: { baseUrl: 'https://api.together.xyz/v1', chatModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' }, note: 'Key from api.together.ai.' },
  { key: 'other', label: 'Other (vLLM, LM Studio, LocalAI…)', values: {}, ask: ['baseUrl', 'chatModel'], note: 'Any server that speaks the OpenAI chat API.' },
];

/** Any AI service with an OpenAI-compatible chat API writes the replies. */
export const registerOpenAiCompatibleProvider = () =>
  registerProvider({
    provider: 'openai_compatible', label: 'Other AI (Groq, OpenRouter, DeepSeek…)', category: 'ai',
    description: 'Use another AI service that works like OpenAI, such as Groq, OpenRouter, DeepSeek, Mistral or Together, to write your WhatsApp and email replies. Knowledge search, photos and voice notes need OpenAI, Gemini or Ollama.',
    multiAccount: false, oauth: false,
    credentialsSchema: z.object({ apiKey: z.string().min(8, 'Paste the whole API key') }),
    configSchema: z.object({ baseUrl: z.string().url('Enter the API address, ending in /v1'), chatModel: z.string().min(1, 'Enter the model name') }).passthrough(),
    fields: [
      { key: 'apiKey', label: 'API key', secret: true, required: true },
      { key: 'baseUrl', label: 'API address', type: 'url', required: true, placeholder: 'https://api.groq.com/openai/v1' },
      { key: 'chatModel', label: 'Model', required: true, placeholder: 'llama-3.3-70b-versatile', hint: 'The exact model name from the service\'s model list.' },
    ],
    presets: PRESETS,
    steps: [
      { text: 'Choose the service above. The address and a good model fill in automatically.' },
      { text: 'Create an API key in that service\'s console and paste it here.' },
      { text: 'Press "Save & test", then choose this AI on the AI Auto-Reply page.' },
    ],
    requirements: ['An API key for an OpenAI-compatible AI service'],
    test: async (c, cfg) => {
      const base = String((cfg as { baseUrl?: string }).baseUrl ?? '').replace(/\/$/, '');
      const r = await httpJson(`${base}/models`, { ...publicFetchInit(aiAllowPrivateUrls), headers: { Authorization: `Bearer ${(c as { apiKey: string }).apiKey}` }, timeoutMs: 10_000 }).catch((e: Error) => ({ ok: false as const, status: 0, data: { error: { message: e.message } } }));
      const err = (r.data as { error?: { message?: string } | string })?.error;
      return r.ok ? { ok: true, message: `Connected (${(r.data as { data?: unknown[] })?.data?.length ?? 0} models available)` } : { ok: false, message: `${base}: ${typeof err === 'string' ? err : err?.message ?? `HTTP ${r.status}`}` };
    },
  });

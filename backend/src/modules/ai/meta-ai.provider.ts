import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { httpJson } from '../../common/utils/http';

const DEFAULT_BASE = 'https://api.llama.com/compat/v1';

/** Meta AI through Meta's Llama API (OpenAI-compatible). Writes replies and reads photos. */
export const registerMetaAiProvider = () =>
  registerProvider({
    provider: 'meta_ai', label: 'Meta AI (Llama)', category: 'ai',
    description: 'Meta\'s Llama models write your WhatsApp and email replies. Knowledge search and voice notes still need OpenAI or Gemini; without them the AI matches your knowledge by words.',
    multiAccount: false, oauth: false,
    credentialsSchema: z.object({ apiKey: z.string().min(10, 'Paste the whole Llama API key') }),
    configSchema: z.object({ chatModel: z.string().min(2).default('Llama-4-Maverick-17B-128E-Instruct-FP8'), baseUrl: z.string().url().optional().or(z.literal('')) }).passthrough(),
    fields: [
      { key: 'apiKey', label: 'Llama API key', secret: true, required: true, placeholder: 'LLM|…' },
      { key: 'chatModel', label: 'Model', type: 'select', advanced: true, options: [
        { value: 'Llama-4-Maverick-17B-128E-Instruct-FP8', label: 'Llama 4 Maverick, recommended' },
        { value: 'Llama-4-Scout-17B-16E-Instruct-FP8', label: 'Llama 4 Scout (faster)' },
        { value: 'Llama-3.3-70B-Instruct', label: 'Llama 3.3 70B' },
        { value: 'Llama-3.3-8B-Instruct', label: 'Llama 3.3 8B (cheapest)' },
      ] },
      { key: 'baseUrl', label: 'Endpoint (only for another Llama host)', type: 'url', advanced: true, placeholder: DEFAULT_BASE, hint: 'Any OpenAI-compatible Llama host works, e.g. Together or Groq, with its own model names.' },
    ],
    steps: [
      { text: 'Sign in to the Llama Developer portal with your Meta account.', url: 'https://llama.developer.meta.com' },
      { text: 'API keys → "Create API key" → copy it.', url: 'https://llama.developer.meta.com/api-keys' },
      { text: 'Paste it here and press "Save & test". Then choose Meta AI on the AI Auto-Reply page.' },
    ],
    requirements: ['Llama API access from Meta (or another OpenAI-compatible Llama host)', 'For knowledge search and voice notes, also connect OpenAI or Gemini'],
    docsUrl: 'https://llama.developer.meta.com/docs',
    test: async (c, cfg) => {
      const base = ((cfg as { baseUrl?: string }).baseUrl || DEFAULT_BASE).replace(/\/$/, '');
      const r = await httpJson(`${base}/models`, { headers: { Authorization: `Bearer ${(c as { apiKey: string }).apiKey}` }, timeoutMs: 10_000 });
      return r.ok ? { ok: true, message: `Meta AI key valid (${r.data?.data?.length ?? 0} models available)` } : { ok: false, message: `Meta AI: ${r.data?.error?.message ?? r.data?.detail ?? `HTTP ${r.status}`}` };
    },
  });

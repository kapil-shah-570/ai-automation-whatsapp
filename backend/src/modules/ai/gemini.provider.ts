import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { httpJson } from '../../common/utils/http';
import { currentGeminiModel } from './ai-providers';

const API = 'https://generativelanguage.googleapis.com/v1beta/openai';

/** Google Gemini: writes replies, reads photos and voice notes, and powers knowledge search. */
export const registerGeminiProvider = () =>
  registerProvider({
    provider: 'gemini', label: 'Google Gemini (AI brain)', category: 'ai',
    description: 'Google\'s AI. Can write replies, read photos and voice notes, and search your knowledge. Use it instead of OpenAI or next to it.',
    multiAccount: false, oauth: false,
    credentialsSchema: z.object({ apiKey: z.string().min(20, 'Paste the whole Gemini API key') }),
    configSchema: z.object({ chatModel: z.string().min(2).default('gemini-3.5-flash-lite'), embeddingModel: z.string().min(2).default('gemini-embedding-001'), transcriptionModel: z.string().optional() }).passthrough(),
    fields: [
      { key: 'apiKey', label: 'Gemini API key', secret: true, required: true, placeholder: 'AIza…' },
      { key: 'chatModel', label: 'Answer quality', type: 'select', advanced: true, options: [
        { value: 'gemini-3.5-flash-lite', label: 'Fast & low cost (gemini-3.5-flash-lite), recommended' },
        { value: 'gemini-3.5-flash', label: 'Better quality, slower (gemini-3.5-flash)' },
      ] },
      { key: 'embeddingModel', label: 'Knowledge search model', type: 'select', advanced: true, hint: 'If you change this, press "Re-learn" on the AI Auto-Reply page', options: [
        { value: 'gemini-embedding-001', label: 'Standard (gemini-embedding-001), recommended' },
      ] },
      { key: 'transcriptionModel', label: 'Voice message model', type: 'select', advanced: true, options: [
        { value: 'gemini-3.5-flash-lite', label: 'Standard (gemini-3.5-flash-lite), recommended' },
        { value: 'gemini-3.5-flash', label: 'Better quality, slower (gemini-3.5-flash)' },
      ] },
    ],
    steps: [
      { text: 'Open Google AI Studio and sign in with a Google account.', url: 'https://aistudio.google.com' },
      { text: 'Get API key → "Create API key" → copy it (it usually starts with AIza).', url: 'https://aistudio.google.com/apikey' },
      { text: 'For more than the free limits, turn on billing for the key\'s Google Cloud project.' },
      { text: 'Paste it here and press "Save & test".' },
    ],
    requirements: ['Gemini API key from Google AI Studio or Google Cloud', 'Billing enabled for production volumes (the free tier has low limits)'],
    docsUrl: 'https://ai.google.dev/gemini-api/docs',
    test: async (c, cfg) => {
      const headers = { Authorization: `Bearer ${(c as { apiKey: string }).apiKey}` };
      const errorOf = (r: { status: number; data: unknown }) => ((Array.isArray(r.data) ? r.data[0] : r.data) as { error?: { message?: string } } | undefined)?.error?.message ?? `HTTP ${r.status}`;
      const r = await httpJson(`${API}/models`, { headers, timeoutMs: 10_000 });
      if (!r.ok) return { ok: false, message: `Gemini: ${errorOf(r)}` };
      // Google lists models that a key may not use, so ask the chosen one for a word. Busy or over the free limit still means it exists.
      const model = currentGeminiModel((cfg as { chatModel?: string }).chatModel || 'gemini-3.5-flash-lite');
      const chat = await httpJson(`${API}/chat/completions`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Say OK' }], max_tokens: 200, reasoning_effort: 'low' }), timeoutMs: 20_000 }).catch(() => null);
      if (chat && [400, 403, 404].includes(chat.status)) return { ok: false, message: `Gemini: ${errorOf(chat)}` };
      return { ok: true, message: `Gemini key valid (${r.data?.data?.length ?? 0} models available)` };
    },
  });

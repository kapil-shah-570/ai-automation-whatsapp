import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { httpJson } from '../../common/utils/http';

/** Google Gemini: writes replies, reads photos and voice notes, and powers knowledge search. */
export const registerGeminiProvider = () =>
  registerProvider({
    provider: 'gemini', label: 'Google Gemini (AI brain)', category: 'ai',
    description: 'Google\'s AI. Can write replies, read photos and voice notes, and search your knowledge. Use it instead of OpenAI or next to it.',
    multiAccount: false, oauth: false,
    credentialsSchema: z.object({ apiKey: z.string().min(20, 'Paste the whole Gemini API key') }),
    configSchema: z.object({ chatModel: z.string().min(2).default('gemini-2.5-flash'), embeddingModel: z.string().min(2).default('gemini-embedding-001'), transcriptionModel: z.string().optional() }).passthrough(),
    fields: [
      { key: 'apiKey', label: 'Gemini API key', secret: true, required: true, placeholder: 'AIza…' },
      { key: 'chatModel', label: 'Answer quality', type: 'select', advanced: true, options: [
        { value: 'gemini-2.5-flash', label: 'Fast & low cost (gemini-2.5-flash), recommended' },
        { value: 'gemini-2.5-flash-lite', label: 'Cheapest (gemini-2.5-flash-lite)' },
        { value: 'gemini-2.5-pro', label: 'Highest quality (gemini-2.5-pro)' },
      ] },
      { key: 'embeddingModel', label: 'Knowledge search model', type: 'select', advanced: true, hint: 'If you change this, press "Re-learn" on the AI Auto-Reply page', options: [
        { value: 'gemini-embedding-001', label: 'Standard (gemini-embedding-001), recommended' },
      ] },
      { key: 'transcriptionModel', label: 'Voice message model', type: 'select', advanced: true, options: [
        { value: 'gemini-2.5-flash', label: 'Standard (gemini-2.5-flash), recommended' },
        { value: 'gemini-2.5-flash-lite', label: 'Cheapest (gemini-2.5-flash-lite)' },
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
    test: async (c) => {
      const r = await httpJson('https://generativelanguage.googleapis.com/v1beta/openai/models', { headers: { Authorization: `Bearer ${(c as { apiKey: string }).apiKey}` }, timeoutMs: 10_000 });
      const err = (Array.isArray(r.data) ? r.data[0] : r.data)?.error?.message;
      return r.ok ? { ok: true, message: `Gemini key valid (${r.data?.data?.length ?? 0} models available)` } : { ok: false, message: `Gemini: ${err ?? `HTTP ${r.status}`}` };
    },
  });

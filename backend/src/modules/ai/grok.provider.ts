import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { httpJson } from '../../common/utils/http';
import { isQuotaError } from './ai.client';
import { GROK_BASE_URL, grokLimits } from './ai-providers';

/** xAI answers errors as { code, error: "text" }. */
const reason = (data: unknown, status: number) => {
  const e = (data as { error?: string | { message?: string } } | undefined)?.error;
  return (typeof e === 'string' ? e : e?.message) ?? `HTTP ${status}`;
};

/** Grok from xAI (OpenAI-compatible). Writes replies, reads photos and understands voice notes. */
export const registerGrokProvider = () =>
  registerProvider({
    provider: 'grok', label: 'Grok (xAI)', category: 'ai',
    description: 'Grok answers your customers on WhatsApp and email. It uses your knowledge, your trained answers and your past chats. It also reads photos and voice notes.',
    multiAccount: false, oauth: false,
    credentialsSchema: z.object({
      apiKey: z.string().trim().min(10, 'Paste the whole Grok API key')
        // Groq is another company with almost the same name: a common mix-up.
        .refine((k) => !k.startsWith('gsk_'), 'This key is from Groq, a different company. Use "Other AI (OpenAI-compatible)" for it, or paste a Grok key from console.x.ai')
        .refine((k) => !k.startsWith('sk-'), 'This is an OpenAI key. Grok keys come from console.x.ai'),
    }),
    configSchema: z.object({ chatModel: z.string().min(2).default('grok-4.7') }).passthrough(),
    fields: [
      { key: 'apiKey', label: 'Grok API key', secret: true, required: true, placeholder: 'xai-…' },
      { key: 'chatModel', label: 'Model', type: 'select', advanced: true, options: [
        { value: 'grok-4.7', label: 'Grok 4.7 (best answers), recommended' },
        { value: 'grok-4.3', label: 'Grok 4.3 (lower cost)' },
      ] },
    ],
    steps: [
      { text: 'Sign in to the xAI console. This is separate from a Grok or X subscription.', url: 'https://console.x.ai' },
      { text: 'Open Billing and add some credit. The API is paid by use.' },
      { text: 'Open API keys, create a key and copy it.' },
      { text: 'Paste it here and press "Save & test". Then open AI Auto-Reply and press "Use Grok for customer replies".' },
    ],
    requirements: ['A Grok API key from console.x.ai with credit on the account', 'Optional: also connect Gemini, OpenAI or Ollama for search by meaning in a large knowledge base'],
    docsUrl: 'https://docs.x.ai',
    // A real (tiny) question: a new xAI account has a valid key but no credit, and listing models would not show that.
    test: async (c, cfg) => {
      const model = (cfg as { chatModel?: string }).chatModel || 'grok-4.7';
      const r = await httpJson(`${GROK_BASE_URL}/chat/completions`, {
        method: 'POST', timeoutMs: 30_000,
        headers: { Authorization: `Bearer ${(c as { apiKey: string }).apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply with the word OK.' }], ...grokLimits(model, 20) }),
      });
      if (r.ok) return { ok: true, message: `Grok works (${model})` };
      const msg = reason(r.data, r.status);
      return { ok: false, message: isQuotaError(r.status, r.data, msg) ? 'Grok: this account has no credit. Add credit in Billing at console.x.ai, then test again.' : `Grok: ${msg}` };
    },
  });

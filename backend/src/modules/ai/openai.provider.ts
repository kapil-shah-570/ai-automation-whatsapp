import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { httpJson } from '../../common/utils/http';

export const registerOpenAIProvider = () =>
  registerProvider({
    provider: 'openai', label: 'OpenAI (AI brain)', category: 'ai', description: 'Powers AI replies on WhatsApp and email, knowledge search and content writing. Only the API key is needed.',
    multiAccount: false, oauth: false,
    credentialsSchema: z.object({ apiKey: z.string().startsWith('sk-', 'OpenAI keys start with sk-'), organization: z.string().optional() }),
    configSchema: z.object({ chatModel: z.string().min(2).default('gpt-4o-mini'), embeddingModel: z.string().min(2).default('text-embedding-3-small'), transcriptionModel: z.string().optional(), baseUrl: z.string().url().optional().or(z.literal('')) }).passthrough(),
    fields: [
      { key: 'apiKey', label: 'OpenAI API key', secret: true, required: true, placeholder: 'sk-…' },
      { key: 'chatModel', label: 'Answer quality', type: 'select', advanced: true, options: [
        { value: 'gpt-4o-mini', label: 'Fast & low cost (gpt-4o-mini), recommended' },
        { value: 'gpt-4.1-mini', label: 'Balanced (gpt-4.1-mini)' },
        { value: 'gpt-4o', label: 'Highest quality (gpt-4o)' },
        { value: 'gpt-4.1', label: 'Highest quality (gpt-4.1)' },
      ] },
      { key: 'embeddingModel', label: 'Knowledge search model', type: 'select', advanced: true, hint: 'If you change this, press "Reprocess" on your knowledge documents', options: [
        { value: 'text-embedding-3-small', label: 'Standard (text-embedding-3-small), recommended' },
        { value: 'text-embedding-3-large', label: 'Large (text-embedding-3-large)' },
      ] },
      { key: 'transcriptionModel', label: 'Voice message model', type: 'select', advanced: true, hint: 'Used to understand WhatsApp voice notes', options: [
        { value: 'whisper-1', label: 'Standard (whisper-1), recommended' },
        { value: 'gpt-4o-mini-transcribe', label: 'Newer & cheaper (gpt-4o-mini-transcribe)' },
        { value: 'gpt-4o-transcribe', label: 'Most accurate (gpt-4o-transcribe)' },
      ] },
      { key: 'organization', label: 'Organization ID (only if you belong to several)', advanced: true, placeholder: 'org-…' },
      { key: 'baseUrl', label: 'Custom endpoint (Azure / compatible services only)', type: 'url', advanced: true, placeholder: 'https://api.openai.com/v1' },
    ],
    steps: [
      { text: 'Sign in at platform.openai.com (this is separate from a ChatGPT subscription).', url: 'https://platform.openai.com/signup' },
      { text: 'Billing → add a payment method and some credit ($5–10 is plenty to start).', url: 'https://platform.openai.com/settings/organization/billing' },
      { text: 'API keys → "Create new secret key" → copy it (it starts with sk-). It is shown only once.', url: 'https://platform.openai.com/api-keys' },
      { text: 'Paste it here and press "Save & test". Everything else can stay as it is.' },
    ],
    requirements: ['OpenAI API key with access to the chosen chat and embedding models', 'Billing enabled on the OpenAI account'],
    docsUrl: 'https://platform.openai.com/docs',
    test: async (c, cfg) => {
      const base = ((cfg as { baseUrl?: string }).baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
      const r = await httpJson(`${base}/models`, { headers: { Authorization: `Bearer ${(c as { apiKey: string }).apiKey}` }, timeoutMs: 10_000 });
      return r.ok ? { ok: true, message: `OpenAI key valid (${r.data?.data?.length ?? 0} models available)` } : { ok: false, message: `OpenAI: ${r.data?.error?.message ?? `HTTP ${r.status}`}` };
    },
  });

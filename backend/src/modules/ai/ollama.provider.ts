import { publicFetchInit } from '../../common/utils/safe-net';
import { aiAllowPrivateUrls } from '../../config/env';
import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { httpJson } from '../../common/utils/http';

const DEFAULT_BASE = 'http://localhost:11434/v1';

/**
 * Ollama: open models (Llama, Qwen, Mistral, Gemma, DeepSeek…) on your own computer or server. No API key and no cost
 * per message; customer messages never leave your server. Uses Ollama's OpenAI-compatible API.
 */
export const registerOllamaProvider = () =>
  registerProvider({
    provider: 'ollama', label: 'Ollama (free, on your own server)', category: 'ai',
    description: 'Run open AI models such as Llama, Qwen or Mistral on your own computer or server. No API key and no cost per message, and customer messages stay on your server. Writes replies and searches your knowledge; photos and voice notes need OpenAI or Gemini.',
    multiAccount: false, oauth: false,
    credentialsSchema: z.object({ apiKey: z.string().optional() }),
    configSchema: z.object({
      baseUrl: z.string().url('Enter the address of your Ollama server, e.g. http://localhost:11434/v1'),
      chatModel: z.string().min(1).default('llama3.1:8b'),
      embeddingModel: z.string().optional(),
    }).passthrough(),
    fields: [
      { key: 'baseUrl', label: 'Ollama address', type: 'url', required: true, placeholder: DEFAULT_BASE, hint: 'Where Ollama runs, ending in /v1. It must be reachable from this server (not only from your own browser).' },
      { key: 'chatModel', label: 'Model for replies', required: true, placeholder: 'llama3.1:8b', hint: 'A model you pulled, e.g. llama3.1:8b, qwen2.5:7b, mistral, gemma2:9b. Bigger models answer better but need more memory.' },
      { key: 'embeddingModel', label: 'Model for knowledge search', placeholder: 'nomic-embed-text', hint: 'Run "ollama pull nomic-embed-text". Leave empty if OpenAI or Gemini does knowledge search.' },
      { key: 'apiKey', label: 'Key (only if your Ollama sits behind a proxy that asks for one)', secret: true, advanced: true },
    ],
    steps: [
      { text: 'Install Ollama on the computer or server that will run the AI.', url: 'https://ollama.com/download' },
      { text: 'Download a model, e.g. "ollama pull llama3.1:8b" (and "ollama pull nomic-embed-text" for knowledge search).', url: 'https://ollama.com/library' },
      { text: 'If Ollama runs on another machine, start it with OLLAMA_HOST=0.0.0.0 so this server can reach it.' },
      { text: 'Enter its address here (e.g. http://localhost:11434/v1) and press "Save & test".' },
    ],
    requirements: ['Ollama running and reachable from this server', 'At least one chat model pulled (8B models need about 8 GB of memory)'],
    docsUrl: 'https://github.com/ollama/ollama/blob/main/docs/openai.md',
    test: async (c, cfg) => {
      const base = String((cfg as { baseUrl?: string }).baseUrl || DEFAULT_BASE).replace(/\/$/, '');
      const key = (c as { apiKey?: string }).apiKey;
      const r = await httpJson(`${base}/models`, { ...publicFetchInit(aiAllowPrivateUrls), headers: key ? { Authorization: `Bearer ${key}` } : {}, timeoutMs: 10_000 }).catch((e: Error) => ({ ok: false as const, status: 0, data: { error: { message: e.message } } }));
      if (!r.ok) return { ok: false, message: `Ollama: cannot reach ${base} (${(r.data as { error?: { message?: string } })?.error?.message ?? `HTTP ${r.status}`}). Is Ollama running and reachable from this server?` };
      const names = ((r.data as { data?: { id?: string }[] })?.data ?? []).map((m) => String(m.id ?? ''));
      const has = (m?: string) => !m || names.some((n) => n === m || n === `${m}:latest` || n.split(':')[0] === m);
      const chatModel = (cfg as { chatModel?: string }).chatModel;
      const embeddingModel = (cfg as { embeddingModel?: string }).embeddingModel;
      if (!has(chatModel)) return { ok: false, message: `Ollama is running, but the model "${chatModel}" is not downloaded. Run "ollama pull ${chatModel}". Available: ${names.join(', ') || 'none'}.` };
      if (!has(embeddingModel)) return { ok: false, message: `The knowledge search model "${embeddingModel}" is not downloaded. Run "ollama pull ${embeddingModel}", or leave the field empty.` };
      return { ok: true, message: `Ollama ready: ${names.length} model${names.length === 1 ? '' : 's'} available` };
    },
  });

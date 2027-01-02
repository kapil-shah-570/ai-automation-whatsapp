import 'dotenv/config';
import { z } from 'zod';

const bool = (def = 'false') =>
  z
    .string()
    .default(def)
    .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  APP_URL: z.string().url().default('http://localhost:3000'),
  API_PUBLIC_URL: z.string().url().default('http://localhost:4000'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  // How many proxies sit in front of the API (Vercel rewrite + host load balancer = 2). Decides the client IP for rate limits.
  // Country assumed for a phone number typed without a country code (e.g. 98XXXXXXXX), when the browser's country does not fit it.
  DEFAULT_PHONE_COUNTRY: z.string().regex(/^[A-Za-z]{2}$/).default('NP'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(1),
  LOG_LEVEL: z.string().default('info'),
  MONGODB_URI: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: z.string().default('15m'),
  /** Days without any use after which a person must sign in again. Using the app starts the count again, so daily users stay signed in. */
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().positive().default(7),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'ENCRYPTION_KEY must be 64 hex chars'),
  MULTI_TENANT: bool('true'),
  /** New signups wait until the ADMIN_EMAIL account (or a super admin) accepts them. false = they start working at once. */
  SIGNUP_APPROVAL: bool('true'),
  /** Look up whether contacts' email domains can receive email (DNS only, nothing is sent). */
  EMAIL_CHECK_DNS: bool('true'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: bool(),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SYSTEM_EMAIL_FROM: z.string().default('AI Business Automation <no-reply@example.com>'),
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_CHAT_MODEL: z.string().default('gpt-4o-mini'),
  OPENAI_EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  /** Speech-to-text model for WhatsApp voice notes. */
  OPENAI_TRANSCRIPTION_MODEL: z.string().default('whisper-1'),
  /** Google Gemini (optional). Used when chosen in AI settings, or when it is the only AI key. */
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_CHAT_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  GEMINI_TRANSCRIPTION_MODEL: z.string().default('gemini-3.5-flash-lite'),
  /** Grok from xAI (optional). Writes replies, reads photos and voice notes; it has no knowledge-search model. */
  XAI_API_KEY: z.string().optional().default(''),
  XAI_CHAT_MODEL: z.string().default('grok-4.7'),
  /** Meta AI: Meta's Llama API (optional, OpenAI-compatible). Writes replies; it has no knowledge-search or voice model. */
  META_AI_API_KEY: z.string().optional().default(''),
  META_AI_CHAT_MODEL: z.string().default('Llama-4-Maverick-17B-128E-Instruct-FP8'),
  META_AI_BASE_URL: z.string().url().default('https://api.llama.com/compat/v1'),
  /** Platform default AI when an organization has not chosen one: auto (first available), openai, gemini, meta_ai, ollama or openai_compatible. */
  /** Ollama on your own computer/server (no key). Empty = not offered as a platform AI. e.g. http://localhost:11434/v1 */
  OLLAMA_BASE_URL: z.string().url().optional().or(z.literal('')).default(''),
  OLLAMA_CHAT_MODEL: z.string().default('llama3.1:8b'),
  OLLAMA_EMBEDDING_MODEL: z.string().default('nomic-embed-text'),
  AI_PROVIDER: z.enum(['auto', 'openai', 'gemini', 'grok', 'meta_ai', 'ollama', 'openai_compatible']).default('auto'),
  /** LinkedIn REST API version (YYYYMM). LinkedIn retires each version about a year after release: bump yearly. */
  LINKEDIN_API_VERSION: z.string().regex(/^\d{6}$/).default('202610'),
  /** Optional MongoDB Atlas Vector Search index name on knowledgechunks.embedding; in-app cosine search otherwise. */
  KB_VECTOR_INDEX: z.string().optional().default(''),
  /** Allow workflow webhooks / n8n on private networks (self-hosted n8n). Off by default (SSRF protection). */
  AUTOMATION_ALLOW_PRIVATE_WEBHOOKS: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  /** Lets organizations point Ollama / "Other AI" at private network addresses. Default: allowed outside production only. */
  AI_ALLOW_PRIVATE_URLS: z.enum(['true', 'false']).optional(),
  /** Lets organizations use mail servers (SMTP / IMAP) on private network addresses. Default: allowed outside production only. */
  MAIL_ALLOW_PRIVATE_HOSTS: z.enum(['true', 'false']).optional(),
  /** Meta Graph API version, for WhatsApp, Facebook and Instagram. Meta removes each version about two years after release. */
  WHATSAPP_GRAPH_VERSION: z.string().regex(/^v\d+\.\d+$/).default('v25.0'),
  WHATSAPP_APP_SECRET: z.string().optional().default(''),
  /** Platform verify token for the WhatsApp webhook (WHATSAPP_VERIFY_TOKEN works too). Each organization also has its own. */
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().optional().default(''),
  /** "Continue with Google" on the login and signup pages. Both empty = the button says it is not available. */
  GOOGLE_CLIENT_ID: z.string().trim().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional().default(''),
  META_APP_ID: z.string().optional().default(''),
  META_APP_SECRET: z.string().optional().default(''),
  LINKEDIN_CLIENT_ID: z.string().optional().default(''),
  LINKEDIN_CLIENT_SECRET: z.string().optional().default(''),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().default(25),
  RUN_WORKERS_IN_API: bool(),
  /** Admin account kept in sync on every API start (created if missing; password/name/role updated if changed). */
  ADMIN_EMAIL: z.string().optional().default('').refine((v) => !v || z.email().safeParse(v).success, 'ADMIN_EMAIL must be an email address'),
  ADMIN_PASSWORD: z.string().optional().default(''),
  ADMIN_NAME: z.string().trim().min(2).max(120).default('Administrator'),
  /** Organization the admin belongs to; created if no organization has this name. */
  ADMIN_ORG_NAME: z.string().trim().min(2).max(120).default('My Business'),
});

const parsed = schema.safeParse({ ...process.env, WHATSAPP_WEBHOOK_VERIFY_TOKEN: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || process.env.WHATSAPP_VERIFY_TOKEN });
if (!parsed.success) {
   
  console.error('Invalid environment configuration:', z.treeifyError(parsed.error));
  process.exit(1);
}

// The example values are public (they are in the repository): with them anyone could forge a login or read stored keys.
if (parsed.data.NODE_ENV === 'production') {
  const e = parsed.data;
  const bad = [
    ...(['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const).filter((k) => /change-me/i.test(e[k])),
    ...(/^(.)\1+$/.test(e.ENCRYPTION_KEY) ? ['ENCRYPTION_KEY'] : []),
  ];
  if (bad.length) {
    console.error(`Refusing to start in production with example secrets: ${bad.join(', ')}. Generate each with: openssl rand -hex 32`);
    process.exit(1);
  }
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
/** Organization-entered AI addresses may reach private networks (a self-hosted Ollama next to this server)? */
export const mailAllowPrivateHosts = env.MAIL_ALLOW_PRIVATE_HOSTS ? env.MAIL_ALLOW_PRIVATE_HOSTS === 'true' : !isProd;
export const aiAllowPrivateUrls = env.AI_ALLOW_PRIVATE_URLS ? env.AI_ALLOW_PRIVATE_URLS === 'true' : !isProd;

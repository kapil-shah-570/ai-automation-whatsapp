import { Schema, model } from 'mongoose';

export const PROVIDERS = ['openai', 'gemini', 'grok', 'meta_ai', 'ollama', 'openai_compatible', 'whatsapp', 'smtp', 'gmail', 'microsoft', 'resend', 'ses', 'facebook', 'instagram', 'linkedin', 'tiktok', 'n8n', 'mailbox', 'google_places', 'serpapi'] as const;
export type Provider = (typeof PROVIDERS)[number];

const integrationSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    provider: { type: String, enum: PROVIDERS, required: true },
    /** Distinguishes multiple accounts of one provider (e.g. several sender mailboxes). */
    accountKey: { type: String, default: 'default' },
    label: String,
    status: { type: String, enum: ['connected', 'error', 'expired', 'disconnected', 'pending'], default: 'pending' },
    /** AES-256-GCM encrypted JSON of secrets. Never returned to clients. */
    credentials: { type: String, select: false },
    /** Non-secret configuration (ids, sender addresses, etc.). */
    config: { type: Schema.Types.Mixed, default: {} },
    /** Public lookup keys used for webhook routing (e.g. WhatsApp phone_number_id). */
    lookupKey: { type: String },
    scopes: [String],
    tokenExpiresAt: Date,
    lastTestedAt: Date,
    lastError: String,
    connectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
integrationSchema.index({ organizationId: 1, provider: 1, accountKey: 1 }, { unique: true });
integrationSchema.index({ provider: 1, lookupKey: 1 });
integrationSchema.index({ status: 1, tokenExpiresAt: 1 });
export const IntegrationModel = model('Integration', integrationSchema);

const integrationLogSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    provider: { type: String, required: true },
    action: { type: String, required: true },
    success: { type: Boolean, required: true },
    message: String,
    metadata: Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
integrationLogSchema.index({ organizationId: 1, createdAt: -1 });
integrationLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 });
export const IntegrationLogModel = model('IntegrationLog', integrationLogSchema);

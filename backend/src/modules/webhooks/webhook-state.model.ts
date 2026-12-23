import { Schema, model } from 'mongoose';

/**
 * Health of one organization's WhatsApp webhook: when Meta last verified the callback URL and when it last
 * delivered an event. Kept apart from the integration so saving credentials never wipes it.
 */
const webhookStateSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    provider: { type: String, default: 'whatsapp' },
    verifiedAt: Date,
    /** How Meta verified: with this organization's own token, or the platform token in .env. */
    verifiedWith: { type: String, enum: ['organization', 'platform'] },
    lastReceivedAt: Date,
    /** messages, statuses, template_status… */
    lastEventType: String,
    received: { type: Number, default: 0 },
    lastErrorAt: Date,
    lastError: String,
  },
  { timestamps: true },
);
webhookStateSchema.index({ organizationId: 1, provider: 1 }, { unique: true });
export const WebhookStateModel = model('WebhookState', webhookStateSchema);

export const touchWebhookState = (organizationId: unknown, set: Record<string, unknown>, inc?: Record<string, number>) =>
  WebhookStateModel.updateOne({ organizationId: organizationId as never, provider: 'whatsapp' }, { $set: set, ...(inc ? { $inc: inc } : {}) }, { upsert: true }).catch(() => undefined);

import { Schema, model } from 'mongoose';

export const SEND_KINDS = ['bulk', 'direct', 'automation', 'ai', 'system'] as const;
export type SendKind = (typeof SEND_KINDS)[number];
export const COUNT_KEYS = ['total', 'queued', 'pending_approval', 'sent', 'delivered', 'read', 'failed', 'blocked', 'cancelled'] as const;

const counts = new Schema(Object.fromEntries(COUNT_KEYS.map((k) => [k, { type: Number, default: 0 }])), { _id: false });

/**
 * One permanent record per organization × day (organization time zone) × person × channel × kind of send.
 * userId is empty for automations/AI/system messages nobody sent by hand. Rebuilt from messages, so it is always exact;
 * recent days are refreshed hourly (delivery receipts keep arriving), older days stay as history.
 */
const usageDailySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    channel: { type: String, enum: ['whatsapp', 'email'], required: true },
    kind: { type: String, enum: SEND_KINDS, required: true },
    counts: { type: counts, default: () => ({}) },
    campaignIds: [{ type: Schema.Types.ObjectId, ref: 'Campaign' }],
    rolledUpAt: { type: Date, required: true },
  },
  { timestamps: true },
);
usageDailySchema.index({ organizationId: 1, date: 1, userId: 1, channel: 1, kind: 1 }, { unique: true });
usageDailySchema.index({ organizationId: 1, userId: 1, date: -1 });
export const UsageDailyModel = model('UsageDaily', usageDailySchema);

const usageStateSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, unique: true },
    backfilledAt: Date,
    backfillFrom: String,
    lastRollupAt: Date,
  },
  { timestamps: true },
);
export const UsageStateModel = model('UsageState', usageStateSchema);

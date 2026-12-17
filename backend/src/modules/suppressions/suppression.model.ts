import { Schema, model } from 'mongoose';
/** Organization-wide suppression list: addresses/numbers that must never be messaged (bounces, complaints, manual). */
const suppressionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    channel: { type: String, enum: ['email', 'whatsapp'], required: true },
    value: { type: String, required: true, lowercase: true, trim: true },
    reason: { type: String, enum: ['hard_bounce', 'complaint', 'unsubscribe', 'manual', 'invalid'], required: true },
    note: String,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
suppressionSchema.index({ organizationId: 1, channel: 1, value: 1 }, { unique: true });
export const SuppressionModel = model('Suppression', suppressionSchema);

export const isSuppressed = async (orgId: string, channel: 'email' | 'whatsapp', value?: string | null) =>
  !!value && !!(await SuppressionModel.exists({ organizationId: orgId, channel, value: value.toLowerCase() }));

export const suppress = async (orgId: string, channel: 'email' | 'whatsapp', value: string, reason: string, note?: string, createdBy?: string) =>
  SuppressionModel.updateOne({ organizationId: orgId, channel, value: value.toLowerCase() }, { $setOnInsert: { reason, note, createdBy } }, { upsert: true });

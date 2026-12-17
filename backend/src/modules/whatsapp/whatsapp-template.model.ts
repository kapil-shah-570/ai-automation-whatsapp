import { Schema, model } from 'mongoose';
const templateSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    providerId: String,
    name: { type: String, required: true },
    language: { type: String, required: true },
    category: { type: String, enum: ['MARKETING', 'UTILITY', 'AUTHENTICATION'], required: true },
    status: { type: String, default: 'PENDING' }, // APPROVED | PENDING | REJECTED | PAUSED | DISABLED
    components: { type: Schema.Types.Mixed, default: [] },
    rejectedReason: String,
    qualityScore: String,
    /** Number of {{n}} body variables, for validation when sending. */
    bodyVariableCount: { type: Number, default: 0 },
    lastSyncedAt: Date,
  },
  { timestamps: true },
);
templateSchema.index({ organizationId: 1, name: 1, language: 1 }, { unique: true });
export const WhatsAppTemplateModel = model('WhatsAppTemplate', templateSchema);

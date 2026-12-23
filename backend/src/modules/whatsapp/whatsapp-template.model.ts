import { Schema, model } from 'mongoose';
const templateSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    providerId: String,
    name: { type: String, required: true },
    language: { type: String, required: true },
    category: { type: String, enum: ['MARKETING', 'UTILITY', 'AUTHENTICATION'], required: true },
    status: { type: String, default: 'PENDING' }, // APPROVED | PENDING | REJECTED | PAUSED | DISABLED, or READY for instant templates
    /**
     * meta: submitted to WhatsApp, which reviews it (can be sent to anyone, any time).
     * instant: saved in this app only, no review, ready at once. Sent as a normal message, which WhatsApp
     * allows only to people who messaged in the last 24 hours.
     */
    source: { type: String, enum: ['meta', 'instant'], default: 'meta' },
    components: { type: Schema.Types.Mixed, default: [] },
    rejectedReason: String,
    qualityScore: String,
    /** Number of {{n}} body variables, for validation when sending. */
    bodyVariableCount: { type: Number, default: 0 },
    lastSyncedAt: Date,
    /** Who made it in this app (empty for templates made in Meta's own tools). Creators can edit and delete their own. */
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
templateSchema.index({ organizationId: 1, name: 1, language: 1 }, { unique: true });
export const WhatsAppTemplateModel = model('WhatsAppTemplate', templateSchema);

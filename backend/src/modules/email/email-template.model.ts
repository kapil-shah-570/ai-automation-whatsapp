import { Schema, model } from 'mongoose';
const emailTemplateSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, maxlength: 120 },
    subject: { type: String, required: true, maxlength: 300 },
    html: { type: String, required: true, maxlength: 200_000 },
    text: { type: String, maxlength: 100_000 },
    category: { type: String, enum: ['marketing', 'transactional', 'follow_up'], default: 'marketing' },
    aiGenerated: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
emailTemplateSchema.index({ organizationId: 1, name: 1 }, { unique: true });
export const EmailTemplateModel = model('EmailTemplate', emailTemplateSchema);

import { Schema, model } from 'mongoose';
const customFieldSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    key: { type: String, required: true, match: /^[A-Za-z0-9_]{1,50}$/ },
    label: { type: String, required: true, maxlength: 80 },
    type: { type: String, enum: ['text', 'number', 'date', 'boolean', 'select'], default: 'text' },
    options: { type: [String], default: [] },
    required: { type: Boolean, default: false },
  },
  { timestamps: true },
);
customFieldSchema.index({ organizationId: 1, key: 1 }, { unique: true });
export const CustomFieldModel = model('CustomField', customFieldSchema);

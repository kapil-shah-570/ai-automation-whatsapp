import { Schema, model } from 'mongoose';

const segmentSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, maxlength: 1000 },
    rules: {
      match: { type: String, enum: ['all', 'any'], default: 'all' },
      conditions: [{ _id: false, field: String, operator: String, value: Schema.Types.Mixed }],
    },
    cachedCount: { type: Number, default: 0 },
    lastComputedAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
segmentSchema.index({ organizationId: 1, name: 1 }, { unique: true });
export const SegmentModel = model('Segment', segmentSchema);

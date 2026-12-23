import { Schema, model } from 'mongoose';

export const ACTIVITY_TYPES = [
  'created', 'updated', 'note', 'imported', 'status_changed', 'consent_changed', 'assigned', 'tagged',
  'whatsapp_sent', 'whatsapp_received', 'email_sent', 'email_received', 'email_event', 'campaign', 'task', 'ai', 'workflow', 'merged',
] as const;

const activitySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    type: { type: String, enum: ACTIVITY_TYPES, required: true },
    title: { type: String, required: true },
    body: String,
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    refType: String,
    refId: String,
    metadata: Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
activitySchema.index({ organizationId: 1, customerId: 1, createdAt: -1 });
activitySchema.index({ organizationId: 1, actorId: 1, createdAt: -1 }, { partialFilterExpression: { actorId: { $exists: true } } });
export const ActivityModel = model('Activity', activitySchema);

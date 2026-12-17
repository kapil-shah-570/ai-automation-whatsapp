import { Schema, model } from 'mongoose';
const taskSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, maxlength: 5000 },
    type: { type: String, enum: ['follow_up', 'call', 'email', 'meeting', 'other'], default: 'follow_up' },
    dueAt: Date,
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User' },
    status: { type: String, enum: ['open', 'done', 'cancelled'], default: 'open' },
    completedAt: Date,
    reminderSentAt: Date,
    source: { type: String, enum: ['manual', 'workflow', 'ai'], default: 'manual' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
taskSchema.index({ organizationId: 1, status: 1, dueAt: 1 });
taskSchema.index({ organizationId: 1, customerId: 1 });
taskSchema.index({ organizationId: 1, assignedTo: 1, status: 1 });
taskSchema.index({ status: 1, dueAt: 1, reminderSentAt: 1 });
export const TaskModel = model('Task', taskSchema);

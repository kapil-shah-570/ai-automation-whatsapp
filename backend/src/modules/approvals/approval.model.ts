import { Schema, model } from 'mongoose';

export const APPROVAL_TYPES = ['campaign', 'social_post', 'marketing_content', 'ai_response', 'workflow'] as const;
export type ApprovalType = (typeof APPROVAL_TYPES)[number];
export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'changes_requested', 'cancelled'] as const;

const approvalSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    type: { type: String, enum: APPROVAL_TYPES, required: true },
    resourceId: { type: Schema.Types.ObjectId, required: true },
    title: { type: String, required: true, maxlength: 300 },
    summary: { type: String, maxlength: 2000 },
    /** Snapshot of what is being approved, so reviewers see exactly what will go out. */
    snapshot: Schema.Types.Mixed,
    status: { type: String, enum: APPROVAL_STATUSES, default: 'pending' },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    decidedAt: Date,
    decisionNote: String,
    comments: [{ userId: { type: Schema.Types.ObjectId, ref: 'User' }, body: String, at: { type: Date, default: Date.now } }],
  },
  { timestamps: true },
);
approvalSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
approvalSchema.index({ organizationId: 1, type: 1, resourceId: 1 });
// Only one open approval per resource.
approvalSchema.index({ type: 1, resourceId: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } });
export const ApprovalModel = model('Approval', approvalSchema);

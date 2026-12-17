import { Schema, model } from 'mongoose';

export const POST_STATUSES = ['draft', 'pending_approval', 'changes_requested', 'rejected', 'scheduled', 'publishing', 'published', 'partially_published', 'failed', 'cancelled'] as const;

const targetSchema = new Schema(
  {
    provider: { type: String, enum: ['facebook', 'instagram', 'linkedin', 'tiktok'], required: true },
    accountKey: { type: String, required: true },
    accountLabel: String,
    status: { type: String, enum: ['pending', 'published', 'failed'], default: 'pending' },
    externalId: String,
    url: String,
    error: String,
    attempts: { type: Number, default: 0 },
    publishedAt: Date,
    metrics: { likes: Number, comments: Number, shares: Number, impressions: Number, updatedAt: Date },
  },
  { _id: true },
);

const socialPostSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    text: { type: String, default: '', maxlength: 63206 },
    mediaUrl: String,
    link: String,
    targets: { type: [targetSchema], validate: [(v: unknown[]) => v.length > 0, 'At least one account is required'] },
    status: { type: String, enum: POST_STATUSES, default: 'draft' },
    scheduledAt: Date,
    publishedAt: Date,
    approvalId: { type: Schema.Types.ObjectId, ref: 'Approval' },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    marketingContentId: { type: Schema.Types.ObjectId, ref: 'MarketingContent' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    lastError: String,
  },
  { timestamps: true },
);
socialPostSchema.index({ organizationId: 1, status: 1, scheduledAt: 1 });
socialPostSchema.index({ organizationId: 1, createdAt: -1 });
export const SocialPostModel = model('SocialPost', socialPostSchema);

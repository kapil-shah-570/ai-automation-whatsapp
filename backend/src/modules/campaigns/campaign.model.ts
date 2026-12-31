import { Schema, model } from 'mongoose';

export const CAMPAIGN_STATUSES = ['draft', 'pending_approval', 'changes_requested', 'rejected', 'scheduled', 'running', 'paused', 'completed', 'cancelled', 'failed'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

const campaignSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, maxlength: 160 },
    description: { type: String, maxlength: 1000 },
    channel: { type: String, enum: ['whatsapp', 'email'], required: true },
    status: { type: String, enum: CAMPAIGN_STATUSES, default: 'draft' },
    audience: {
      type: { type: String, enum: ['all', 'segment', 'rules', 'customers', 'file'], required: true },
      segmentId: { type: Schema.Types.ObjectId, ref: 'Segment' },
      rules: Schema.Types.Mixed,
      customerIds: [{ type: Schema.Types.ObjectId, ref: 'Customer' }],
      /** type 'file': the imported Excel files. */
      importIds: [{ type: Schema.Types.ObjectId, ref: 'CustomerImport' }],
      /** type 'file': only people who did ('yes') or did not ('no') get a bulk message on this channel yet. */
      /** Email: also leave out risky addresses. */
      skipRisky: Boolean,
      sentBefore: { type: String, enum: ['yes', 'no'] },
    },
    /** Channel content. whatsapp: a WaOutbound message (usually a template). email: subject/html/text + sender. */
    content: {
      whatsapp: Schema.Types.Mixed,
      email: { subject: String, html: String, text: String, source: String, design: String, banner: { title: String, subtitle: String, imageUrl: String }, colors: { main: String, text: String, background: String }, preheader: String, templateId: { type: Schema.Types.ObjectId, ref: 'EmailTemplate' }, provider: String, accountKey: String },
    },
    purpose: { type: String, enum: ['marketing', 'service'], default: 'marketing' },
    scheduledAt: Date,
    respectQuietHours: { type: Boolean, default: true },
    /** Set while dispatch is held back by quiet hours: when sending will start. */
    deferredUntil: Date,
    /** Max sends per minute (spreads delivery over time). */
    throttlePerMinute: { type: Number, default: 60, min: 1, max: 1000 },
    audienceSize: Number,
    stats: { targeted: Number, queued: Number, blocked: Number, sent: Number, delivered: Number, read: Number, failed: Number, returned: Number, badEmail: Number, updatedAt: Date },
    approvalId: { type: Schema.Types.ObjectId, ref: 'Approval' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    /** Who pressed Send/Launch: every message of this campaign counts towards this person's usage. */
    launchedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    launchedAt: Date,
    completedAt: Date,
    lastError: String,
    /** Set when sending was paused automatically to protect the sender's reputation (bounces, spam reports, WhatsApp quality). */
    autoPaused: { reason: String, at: Date },
    /** Counts when a person resumed after an automatic pause: only what happens after that can pause it again. */
    healthFrom: { attempted: Number, bounced: Number, complained: Number, failed: Number },
  },
  { timestamps: true },
);
campaignSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
campaignSchema.index({ status: 1, scheduledAt: 1 });
campaignSchema.index({ organizationId: 1, launchedBy: 1, launchedAt: -1 });
export const CampaignModel = model('Campaign', campaignSchema);

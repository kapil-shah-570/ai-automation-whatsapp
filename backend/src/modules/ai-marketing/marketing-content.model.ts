import { Schema, model } from 'mongoose';

export const CONTENT_TYPES = ['social_post', 'whatsapp_message', 'email_campaign', 'ad_copy', 'blog_post', 'blog_outline', 'offer', 'subject_lines', 'cta_variants', 'hashtags'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];
export const CONTENT_STATUSES = ['draft', 'pending_approval', 'changes_requested', 'rejected', 'approved', 'used', 'archived'] as const;

const versionSchema = new Schema(
  {
    n: { type: Number, required: true },
    source: { type: String, enum: ['ai', 'human'], required: true },
    title: String,
    body: { type: String, maxlength: 20000 },
    subject: String,
    cta: String,
    hashtags: [String],
    variants: [String],
    outline: [String],
    notes: String,
    /** The AI's formatted text (headings, **bold**, [button: …](link)) that `body` HTML was made from; used when regenerating. */
    bodySource: { type: String, maxlength: 20000 },
    /** WhatsApp: template header and footer text and buttons, carried into the WhatsApp template. */
    header: String,
    footer: String,
    buttons: [{ _id: false, type: { type: String, enum: ['URL', 'QUICK_REPLY'] }, text: String, url: String }],
    /** Blog posts: SEO meta description and URL slug (keywords are in hashtags). */
    metaDescription: String,
    slug: String,
    instructions: String,
    model: String,
    warnings: [String],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const contentSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    type: { type: String, enum: CONTENT_TYPES, required: true },
    title: { type: String, required: true, maxlength: 200 },
    brief: {
      goal: String, audience: String, product: String, tone: String, platform: String, language: String, offer: String, keywords: String, extra: String,
    },
    status: { type: String, enum: CONTENT_STATUSES, default: 'draft' },
    versions: { type: [versionSchema], default: [] },
    currentVersion: { type: Number, default: 1 },
    approvalId: { type: Schema.Types.ObjectId, ref: 'Approval' },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedVersion: Number,
    usedIn: [{ _id: false, kind: { type: String, enum: ['campaign', 'social_post'] }, id: Schema.Types.ObjectId, at: Date }],
    tags: [String],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
contentSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
contentSchema.index({ organizationId: 1, type: 1, createdAt: -1 });
export const MarketingContentModel = model('MarketingContent', contentSchema);

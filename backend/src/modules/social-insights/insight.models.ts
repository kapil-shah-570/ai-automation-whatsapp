import { Schema, model } from 'mongoose';

export const INSIGHT_SOURCES = ['own', 'competitor', 'hashtag'] as const;
export const INSIGHT_PROVIDERS = ['facebook', 'instagram', 'linkedin', 'tiktok'] as const;
export const MEDIA_TYPES = ['image', 'video', 'reel', 'carousel', 'text', 'link'] as const;

/** One post seen on a platform: the org's own, a watched competitor's, or a top post for a watched hashtag. */
const itemSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    provider: { type: String, enum: INSIGHT_PROVIDERS, required: true },
    source: { type: String, enum: INSIGHT_SOURCES, required: true },
    /** own: connection account key; competitor: username; hashtag: tag without # */
    sourceKey: { type: String, required: true },
    externalId: { type: String, required: true },
    url: String,
    text: { type: String, maxlength: 4000 },
    mediaType: { type: String, enum: MEDIA_TYPES, default: 'image' },
    postedAt: { type: Date, required: true },
    likes: { type: Number, default: 0 },
    comments: { type: Number, default: 0 },
    shares: { type: Number, default: 0 },
    views: Number,
    /** likes + 2×comments + 3×shares + views/100 */
    score: { type: Number, default: 0 },
    hashtags: { type: [String], default: [] },
    author: String,
    followers: Number,
    fetchedAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
);
itemSchema.index({ organizationId: 1, provider: 1, source: 1, sourceKey: 1, externalId: 1 }, { unique: true });
itemSchema.index({ organizationId: 1, source: 1, postedAt: -1 });
itemSchema.index({ organizationId: 1, score: -1 });
itemSchema.index({ fetchedAt: 1 }, { expireAfterSeconds: 180 * 86400 }); // items not seen for 6 months disappear
export const InsightItemModel = model('SocialInsightItem', itemSchema);

/** AI content ideas generated from the insight data. */
const reportSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    request: { platforms: [String], focus: String, count: Number },
    summary: String,
    themes: [{ _id: false, title: String, why: String, evidence: String }],
    ideas: [{ platform: String, format: String, title: String, hook: String, caption: String, hashtags: [String], bestTime: String, why: String }],
    avoid: [String],
    basedOn: { ownPosts: Number, marketPosts: Number, days: Number },
    model: String,
    usage: { promptTokens: Number, completionTokens: Number },
  },
  { timestamps: true },
);
reportSchema.index({ organizationId: 1, createdAt: -1 });
export const InsightReportModel = model('SocialInsightReport', reportSchema);

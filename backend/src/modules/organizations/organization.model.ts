import { Schema, model, type InferSchemaType } from 'mongoose';
import { AI_CHOICES } from '../ai/ai-providers';

const organizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    plan: { type: String, default: 'standard' },
    settings: {
      timezone: { type: String, default: 'UTC' },
      defaultCountry: { type: String, default: 'US' },
      defaultLanguage: { type: String, default: 'en' },
      brand: {
        description: { type: String, default: '' },
        voice: { type: String, default: '' },
        targetAudience: { type: String, default: '' },
        objectives: { type: String, default: '' },
        website: { type: String, default: '' },
        competitors: { type: String, default: '' },
        /** Shown at the top of designed emails (https link to a PNG/JPG). */
        logoUrl: { type: String, default: '' },
        /** Brand colour for email buttons, links and banners (#rrggbb). */
        color: { type: String, default: '' },
      },
      approvals: {
        /** Bulk WhatsApp and email go out when Send is pressed. Admins can turn approval on in Settings → Policies. */
        bulkWhatsapp: { type: Boolean, default: false },
        bulkEmail: { type: Boolean, default: false },
        /** 2 = bulk sends need no approval by default (organizations made before were moved over once). */
        defaultsVersion: { type: Number, default: 2 },
        socialPublish: { type: Boolean, default: true },
        aiPublicContent: { type: Boolean, default: true },
        promotionalOffers: { type: Boolean, default: true },
        sensitiveResponses: { type: Boolean, default: true },
        /** AI-generated WhatsApp messages and email templates. Off: ready to use as soon as they are generated. */
        messageTemplates: { type: Boolean, default: false },
      },
      messaging: {
        maxMessagesPerCustomerPerWeek: { type: Number, default: 3 },
        quietHoursStart: { type: Number, default: 21 },
        quietHoursEnd: { type: Number, default: 8 },
      },
      ai: {
        autoReplyEnabled: { type: Boolean, default: false },
        confidenceThreshold: { type: Number, default: 0.7, min: 0, max: 1 },
        escalationKeywords: { type: [String], default: ['refund', 'lawyer', 'complaint', 'cancel', 'urgent'] },
        /** AI answers customer emails received in a connected support mailbox. */
        emailAutoReplyEnabled: { type: Boolean, default: false },
        /** When the AI hands over to a human, tell the customer a colleague will follow up (max once per 12h per conversation). */
        holdingReplyEnabled: { type: Boolean, default: true },
        holdingReplyText: { type: String, trim: true, maxlength: 500 },
        /** Email sign-off used by AI replies, e.g. "Best regards,\nSara – Acme Support". */
        signature: { type: String, trim: true, maxlength: 300 },
        /** Which AI writes (auto = first connected). Customer replies can use a different one (auto = same as provider). */
        provider: { type: String, enum: [...AI_CHOICES], default: 'auto' },
        replyProvider: { type: String, enum: [...AI_CHOICES], default: 'auto' },
        /** Before answering, the AI first works out what the customer is really asking (one extra, small AI call). */
        analyzeFirst: { type: Boolean, default: true },
        /** Learn from how the team answered customers in past chats, and use those replies as examples. */
        learnFromChats: { type: Boolean, default: true },
      },
      /** Social insights: what to watch in the market (Instagram) and the last refresh outcome. */
      insights: {
        hashtags: { type: [String], default: [] },
        competitors: { type: [String], default: [] },
        lastRefreshedAt: Date,
        lastErrors: { type: [String], default: [] },
      },
      automation: {
        /** Hosts that "Call webhook" workflow steps may reach (exact host match). */
        allowedWebhookHosts: { type: [String], default: [] },
      },
    },
  },
  { timestamps: true },
);

export type Organization = InferSchemaType<typeof organizationSchema>;
export const OrganizationModel = model('Organization', organizationSchema);

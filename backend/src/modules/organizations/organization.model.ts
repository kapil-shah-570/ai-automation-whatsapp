import { Schema, model, type InferSchemaType } from 'mongoose';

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
      },
      approvals: {
        bulkWhatsapp: { type: Boolean, default: true },
        bulkEmail: { type: Boolean, default: true },
        socialPublish: { type: Boolean, default: true },
        aiPublicContent: { type: Boolean, default: true },
        promotionalOffers: { type: Boolean, default: true },
        sensitiveResponses: { type: Boolean, default: true },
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
        holdingReplyEnabled: { type: Boolean, default: false },
        holdingReplyText: { type: String, trim: true, maxlength: 500 },
        /** Email sign-off used by AI replies, e.g. "Best regards,\nSara – Acme Support". */
        signature: { type: String, trim: true, maxlength: 300 },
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

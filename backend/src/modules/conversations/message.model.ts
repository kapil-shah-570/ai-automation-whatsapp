import { Schema, model } from 'mongoose';

export const MESSAGE_STATUSES = ['queued', 'pending_approval', 'sent', 'delivered', 'read', 'failed', 'received', 'blocked', 'cancelled'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

const messageSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    channel: { type: String, enum: ['whatsapp', 'email'], required: true },
    direction: { type: String, enum: ['inbound', 'outbound'], required: true },
    type: { type: String, enum: ['text', 'template', 'image', 'document', 'video', 'audio', 'interactive', 'sticker', 'location', 'contacts', 'button', 'reaction', 'email', 'unsupported'], default: 'text' },
    body: String,
    subject: String,
    template: { name: String, language: String, components: Schema.Types.Mixed },
    media: {
      link: String, id: String, mimeType: String, caption: String, filename: String,
      /** Filled by the AI for inbound media: voice-note transcript, or what a photo/document shows. */
      transcript: String, description: String,
    },
    interactive: Schema.Types.Mixed,
    status: { type: String, enum: MESSAGE_STATUSES, default: 'queued' },
    statusHistory: [{ _id: false, status: String, at: Date }],
    providerMessageId: String,
    error: { code: String, message: String },
    /** Who/what produced the message. */
    source: { type: String, enum: ['agent', 'ai', 'campaign', 'workflow', 'customer', 'system', 'api'], default: 'agent' },
    sentBy: { type: Schema.Types.ObjectId, ref: 'User' },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign' },
    workflowRunId: { type: Schema.Types.ObjectId },
    idempotencyKey: String,
    ai: { confidence: Number, intent: String, sources: [String], draft: Boolean },
    /** Inbound message the AI could not answer confidently: shown in red in the inbox (never sent to the customer). */
    needsHuman: { reason: String, at: Date },
    sentAt: Date,
    deliveredAt: Date,
    readAt: Date,
    failedAt: Date,
  },
  { timestamps: true },
);
messageSchema.index({ organizationId: 1, conversationId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ providerMessageId: 1 }, { unique: true, partialFilterExpression: { providerMessageId: { $type: 'string' } } });
messageSchema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
messageSchema.index({ organizationId: 1, channel: 1, direction: 1, createdAt: -1 });
messageSchema.index({ organizationId: 1, customerId: 1, direction: 1, source: 1, createdAt: -1 });
messageSchema.index({ organizationId: 1, campaignId: 1, status: 1 });
messageSchema.index({ organizationId: 1, sentBy: 1, createdAt: -1 }, { partialFilterExpression: { sentBy: { $exists: true } } });
export const MessageModel = model('Message', messageSchema);

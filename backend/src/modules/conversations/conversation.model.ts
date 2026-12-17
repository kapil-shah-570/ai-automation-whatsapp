import { Schema, model } from 'mongoose';

const conversationSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    channel: { type: String, enum: ['whatsapp', 'email'], required: true },
    status: { type: String, enum: ['open', 'pending', 'closed'], default: 'open' },
    /** ai = AI agent may respond (subject to policy); human = agent took over, AI stays silent. */
    mode: { type: String, enum: ['ai', 'human'], default: 'ai' },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User' },
    lastMessageAt: Date,
    lastInboundAt: Date,
    lastMessagePreview: String,
    lastDirection: { type: String, enum: ['inbound', 'outbound'] },
    unreadCount: { type: Number, default: 0 },
    escalated: { reason: String, at: Date },
    summary: String,
    intent: String,
  },
  { timestamps: true },
);
conversationSchema.index({ organizationId: 1, customerId: 1, channel: 1 }, { unique: true });
conversationSchema.index({ organizationId: 1, status: 1, lastMessageAt: -1 });
conversationSchema.index({ organizationId: 1, assignedTo: 1, status: 1 });
export const ConversationModel = model('Conversation', conversationSchema);

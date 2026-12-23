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
    /** Set when the AI hands the conversation to a person. Agents are alerted until someone acknowledges it. */
    escalated: {
      reason: String, at: Date,
      /** The customer message the AI could not answer (highlighted in the inbox). */
      messageId: { type: Schema.Types.ObjectId, ref: 'Message' },
      acknowledgedAt: Date,
      acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    },
    summary: String,
    intent: String,
  },
  { timestamps: true },
);
conversationSchema.index({ organizationId: 1, customerId: 1, channel: 1 }, { unique: true });
conversationSchema.index({ organizationId: 1, status: 1, lastMessageAt: -1 });
conversationSchema.index({ organizationId: 1, assignedTo: 1, status: 1 });
conversationSchema.index({ organizationId: 1, 'escalated.acknowledgedAt': 1, 'escalated.at': -1 }, { partialFilterExpression: { 'escalated.at': { $exists: true } } });
export const ConversationModel = model('Conversation', conversationSchema);

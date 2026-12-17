import { Schema, model } from 'mongoose';
/** Every AI call that produced customer- or user-facing output: audit trail, evaluation and usage accounting. */
const aiInteractionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    kind: { type: String, enum: ['support_reply', 'support_draft', 'assistant', 'summary', 'marketing', 'evaluation'], required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation' },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    input: { type: String, maxlength: 8000 },
    output: { type: String, maxlength: 16000 },
    intent: String,
    confidence: Number,
    retrievalScore: Number,
    sources: [{ _id: false, documentId: Schema.Types.ObjectId, title: String, score: Number }],
    escalated: Boolean,
    escalationReason: String,
    action: { type: String, enum: ['auto_sent', 'drafted', 'escalated', 'answered', 'blocked', 'error'] },
    model: String,
    usage: { promptTokens: Number, completionTokens: Number, embeddingTokens: Number },
    latencyMs: Number,
    feedback: { rating: { type: String, enum: ['up', 'down'] }, note: String, by: { type: Schema.Types.ObjectId, ref: 'User' }, at: Date },
    error: String,
  },
  { timestamps: true },
);
aiInteractionSchema.index({ organizationId: 1, createdAt: -1 });
aiInteractionSchema.index({ organizationId: 1, kind: 1, createdAt: -1 });
export const AiInteractionModel = model('AiInteraction', aiInteractionSchema);

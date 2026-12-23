import { Schema, model } from 'mongoose';

/** Shortens long text instead of failing: a long customer email must never stop the reply from being logged (or sent). */
const cut = (max: number) => (v: unknown) => (typeof v === 'string' && v.length > max ? `${v.slice(0, max - 1)}…` : v);
/** Every AI call that produced customer- or user-facing output: audit trail, evaluation and usage accounting. */
const aiInteractionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    kind: { type: String, enum: ['support_reply', 'support_draft', 'assistant', 'summary', 'marketing', 'evaluation'], required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation' },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    input: { type: String, maxlength: 8000, set: cut(8000) },
    output: { type: String, maxlength: 16000, set: cut(16000) },
    /** What the AI understood before answering (language, questions, sentiment…). */
    analysis: Schema.Types.Mixed,
    intent: String,
    confidence: Number,
    retrievalScore: Number,
    sources: [{ _id: false, documentId: Schema.Types.ObjectId, type: { type: String, enum: ['knowledge', 'trained', 'memory'] }, title: String, score: Number }],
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

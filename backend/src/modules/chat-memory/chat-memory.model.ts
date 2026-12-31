import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * One thing the AI learned from a past chat: what a customer asked and the answer that was sent.
 * Personal details (emails, phone and account numbers, the customer's name) are masked before saving.
 */
const chatMemorySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    channel: { type: String, enum: ['whatsapp', 'email'], required: true },
    question: { type: String, required: true, maxlength: 2000 },
    answer: { type: String, required: true, maxlength: 2000 },
    /** team: a person wrote it. ai: the AI's own confident answer that nobody had to correct (weaker, never enough on its own). */
    learnedFrom: { type: String, enum: ['team', 'ai'], default: 'team' },
    /** The reply this was learned from (one memory per reply); for "ai" the logged AI answer. */
    replyMessageId: { type: Schema.Types.ObjectId, required: true },
    answeredBy: { type: Schema.Types.ObjectId, ref: 'User' },
    answeredAt: { type: Date, required: true },
    vector: { type: [Number], select: false },
    embeddingModel: String,
    /** How often it was given to the AI as an example. */
    used: { type: Number, default: 0 },
  },
  { timestamps: true },
);
chatMemorySchema.index({ organizationId: 1, replyMessageId: 1 }, { unique: true });
chatMemorySchema.index({ organizationId: 1, answeredAt: -1 });
chatMemorySchema.index({ organizationId: 1, used: -1 });
// Word search to find candidates quickly; 'none' keeps every language (no English-only stemming or stop words).
chatMemorySchema.index({ question: 'text' }, { default_language: 'none', language_override: 'textSearchLanguage' });

export type ChatMemory = InferSchemaType<typeof chatMemorySchema>;
export const ChatMemoryModel = model('ChatMemory', chatMemorySchema);

/** Where learning stopped last time, per organization. */
const chatMemoryStateSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, unique: true },
    lastMessageId: { type: Schema.Types.ObjectId },
    lastInteractionId: { type: Schema.Types.ObjectId },
    /** Which way of reading chats was used: when it improves, older chats are read again once. */
    version: Number,
    lastRunAt: Date,
    learning: { type: Boolean, default: false },
    error: String,
  },
  { timestamps: true },
);
export const ChatMemoryStateModel = model('ChatMemoryState', chatMemoryStateSchema);

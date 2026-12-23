import { Schema, model } from 'mongoose';

export const ANSWER_MODES = ['exact', 'ai'] as const;
export const ANSWER_CHANNELS = ['whatsapp', 'email'] as const;

/**
 * A question the business taught the auto-reply, with the ways customers ask it and the answer to give.
 * mode "exact": sent word for word when a customer asks it (works even without an AI key).
 * mode "ai": a trusted fact the AI writes its reply from.
 */
const trainedAnswerSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    question: { type: String, required: true, trim: true, maxlength: 500 },
    /** Other ways customers ask the same thing ("how much?", "price list pls", "kati ho?"). */
    variations: { type: [String], default: [] },
    answer: { type: String, required: true, trim: true, maxlength: 4000 },
    mode: { type: String, enum: ANSWER_MODES, default: 'exact' },
    channels: { type: [String], enum: ANSWER_CHANNELS, default: ['whatsapp', 'email'] },
    /** Optional words that must all appear for a match (e.g. "refund", "policy"). */
    keywords: { type: [String], default: [] },
    category: { type: String, trim: true, maxlength: 60 },
    enabled: { type: Boolean, default: true },
    source: { type: String, enum: ['manual', 'suggested', 'bulk', 'conversation'], default: 'manual' },
    /** One vector per question/variation, for "similar meaning" matching. Empty when no AI key is connected. */
    vectors: { type: [{ _id: false, text: String, v: [Number] }], default: [], select: false },
    embeddingModel: String,
    embeddedAt: Date,
    stats: { matched: { type: Number, default: 0 }, sent: { type: Number, default: 0 }, lastMatchedAt: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
trainedAnswerSchema.index({ organizationId: 1, enabled: 1 });
trainedAnswerSchema.index({ organizationId: 1, updatedAt: -1 });
export const TrainedAnswerModel = model('TrainedAnswer', trainedAnswerSchema);

/** A question customers keep asking (or the AI could not answer), found in past chats, waiting for a yes/no. */
const answerSuggestionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    key: { type: String, required: true }, // normalised question, so a dismissed one is not suggested again
    kind: { type: String, enum: ['frequent', 'unanswered'], required: true },
    question: { type: String, required: true, maxlength: 500 },
    variations: { type: [String], default: [] },
    answer: { type: String, default: '', maxlength: 4000 },
    answerFrom: { type: String, enum: ['team', 'knowledge', 'none'], default: 'none' },
    count: { type: Number, default: 1 },
    unanswered: { type: Number, default: 0 },
    examples: { type: [{ _id: false, text: String, conversationId: Schema.Types.ObjectId, channel: String, at: Date }], default: [] },
    status: { type: String, enum: ['pending', 'accepted', 'dismissed'], default: 'pending' },
    trainedAnswerId: { type: Schema.Types.ObjectId, ref: 'TrainedAnswer' },
    lastSeenAt: Date,
  },
  { timestamps: true },
);
answerSuggestionSchema.index({ organizationId: 1, key: 1 }, { unique: true });
answerSuggestionSchema.index({ organizationId: 1, status: 1, unanswered: -1, count: -1 });
export const AnswerSuggestionModel = model('AnswerSuggestion', answerSuggestionSchema);

/** When the last "find questions in my chats" scan ran, per organization. */
const trainingStateSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, unique: true },
  scanning: { type: Boolean, default: false },
  scanStartedAt: Date,
  lastScanAt: Date,
  scanned: Number,
  found: Number,
  error: String,
});
export const TrainingStateModel = model('TrainingState', trainingStateSchema);

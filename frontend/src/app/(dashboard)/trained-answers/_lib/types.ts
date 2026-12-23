export type AnswerMode = 'exact' | 'ai';
export type AnswerChannel = 'whatsapp' | 'email';

export interface TrainedAnswer {
  _id: string; question: string; variations: string[]; answer: string; mode: AnswerMode; channels: AnswerChannel[];
  keywords: string[]; category?: string; enabled: boolean; source: 'manual' | 'suggested' | 'bulk' | 'conversation';
  embeddedAt?: string; stats?: { matched: number; sent: number; lastMatchedAt?: string }; updatedAt: string;
}

/** The add / edit form's values. */
export interface QaDraft { question: string; variations: string[]; answer: string; mode: AnswerMode; channels: AnswerChannel[]; keywords: string[]; category?: string }

export interface TrainedCounts { all: number; enabled: number; exact: number; sent: number; meaning: number }

export interface AnswerSuggestion {
  _id: string; kind: 'frequent' | 'unanswered'; question: string; variations: string[]; answer: string; answerFrom: 'team' | 'knowledge' | 'none';
  count: number; unanswered: number; examples: { text: string; channel: string; at: string }[]; lastSeenAt?: string;
}

export interface TrainingState { scanning: boolean; lastScanAt: string | null; scanned: number; found: number; error: string | null; pending: number }

export interface MatchView { id: string; question: string; answer: string; mode: AnswerMode; score: number; method: 'words' | 'meaning' | 'keywords'; matchedText: string; strong: boolean }
export interface TestResult {
  action: 'trained_exact' | 'ai' | 'escalate' | 'no_ai'; reply: string; confidence?: number; escalationReason?: string; note?: string;
  match: MatchView | null; related: MatchView[];
}

export const MODE_LABEL: Record<AnswerMode, string> = { exact: 'Send exactly', ai: 'AI uses it' };
export const MODE_HINT: Record<AnswerMode, string> = {
  exact: 'Your answer is sent word for word when a customer asks this (works even without an AI key).',
  ai: 'The AI writes the reply itself, using your answer as the facts. Better for questions asked in many different ways.',
};

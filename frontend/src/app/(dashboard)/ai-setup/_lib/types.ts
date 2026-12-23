import type { AiChoice } from '@/types/api';

/** The organization's AI settings (settings.ai), as saved by this page. */
export interface AiSettings {
  autoReplyEnabled?: boolean; emailAutoReplyEnabled?: boolean; confidenceThreshold?: number; escalationKeywords?: string[];
  holdingReplyEnabled?: boolean; holdingReplyText?: string; signature?: string;
  provider?: AiChoice; replyProvider?: AiChoice; analyzeFirst?: boolean; learnFromChats?: boolean;
}

export type SaveAi = (patch: AiSettings) => void;

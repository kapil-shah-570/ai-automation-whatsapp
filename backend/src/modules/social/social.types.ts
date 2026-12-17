export class SocialApiError extends Error {
  constructor(message: string, public readonly retryable: boolean, public readonly authError = false) { super(message); }
}
export interface PublishInput { text: string; mediaUrl?: string; link?: string }
export interface PublishResult { externalId: string; url?: string }
export interface Metrics { likes?: number; comments?: number; shares?: number; impressions?: number }
/** Which connection a call is for: lets clients cache or rotate tokens (TikTok). */
export interface ClientCtx { orgId: string; accountKey: string }

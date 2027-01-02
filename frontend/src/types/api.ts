export interface PageMeta { page: number; limit: number; total: number; pages: number; /** Cursor-paged lists: more items exist past this page. */ hasMore?: boolean }
/** GET /conversations/escalations/pending: hand-offs no agent has acknowledged yet. */
export interface PendingEscalation { conversationId: string; channel: 'whatsapp' | 'email'; reason: string; at: string; customerName: string; preview: string }
export interface ApiEnvelope<T> { success: boolean; data?: T; meta?: PageMeta; error?: { code: string; message: string; details?: unknown } }

export type Role = 'super_admin' | 'org_admin' | 'marketing_manager' | 'support_agent' | 'employee' | 'viewer';
/** pending = signed up, waiting for an admin; rejected = an admin said no. */
export type UserStatus = 'active' | 'disabled' | 'pending' | 'rejected';
export interface User {
  id: string; organizationId: string; email: string; fullName: string; role: Role; status: UserStatus;
  emailVerified: boolean; phone?: string; jobTitle?: string; lastLoginAt?: string; createdAt: string;
  notificationPreferences?: { inApp: boolean; email: boolean; categories: Record<string, boolean> };
}
export interface OrgSettings {
  timezone: string; defaultCountry: string; defaultLanguage: string;
  brand: { description: string; voice: string; targetAudience: string; objectives: string; website: string; competitors: string; logoUrl?: string; color?: string };
  approvals: Record<'bulkWhatsapp' | 'bulkEmail' | 'socialPublish' | 'aiPublicContent' | 'promotionalOffers' | 'sensitiveResponses' | 'messageTemplates', boolean>;
  messaging: { maxMessagesPerCustomerPerWeek: number; quietHoursStart: number; quietHoursEnd: number };
  ai: { autoReplyEnabled: boolean; confidenceThreshold: number; escalationKeywords: string[] };
  automation?: { allowedWebhookHosts: string[] };
}
export interface Me {
  user: User;
  organization: { id: string; name: string; slug: string; settings: OrgSettings };
  permissions: string[];
  multiTenant: boolean;
  /** The .env admin or a super admin: accepts signups and sees every organization. */
  platformOwner?: boolean;
}
/** After signup: a session, or no session because an admin must accept the account first. */
export type SignupResult = { accessToken: string; user: User } | { pendingApproval: true; email: string };

export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'proposal' | 'customer' | 'lost';
export type ConsentStatus = 'opted_in' | 'opted_out' | 'unknown';
export interface ConsentChannel { status: ConsentStatus; updatedAt?: string; source?: string; note?: string }
/** Does this contact's email address work? Proven only when "verified". */
export interface EmailCheck { status: 'verified' | 'ok' | 'risky' | 'bad' | 'unknown'; reason?: string; suggestion?: string; checkedAt?: string }
export interface Customer {
  _id: string; fullName: string; phone?: string; email?: string; companyName?: string;
  address?: { line1?: string; line2?: string; city?: string; state?: string; postalCode?: string };
  country?: string; category?: string; tags: string[]; source?: string; leadStatus: LeadStatus;
  assignedTo?: { _id: string; fullName: string; email: string } | null; notes?: string;
  consent: { whatsapp: ConsentChannel; email: ConsentChannel; sms: ConsentChannel };
  preferredLanguage?: string; communicationPreferences?: { preferredChannel: string; doNotContact: boolean };
  customFields?: Record<string, string | number | boolean>; lastActivityAt?: string; lastContactedAt?: string; lastInboundAt?: string;
  archivedAt?: string; createdAt: string; emailCheck?: EmailCheck;
}
export interface Activity { _id: string; type: string; title: string; body?: string; actorId?: { fullName: string } | null; metadata?: Record<string, unknown>; createdAt: string }
export interface Task { _id: string; title: string; description?: string; type: string; dueAt?: string; status: 'open' | 'done' | 'cancelled'; customerId?: { _id: string; fullName: string } | null; assignedTo?: { _id: string; fullName: string } | null; createdAt: string }
export interface CustomField { _id: string; key: string; label: string; type: 'text' | 'number' | 'date' | 'boolean' | 'select'; options: string[]; required: boolean }
export interface RuleCondition { field: string; operator: string; value?: unknown }
export interface RuleSet { match: 'all' | 'any'; conditions: RuleCondition[] }
export interface Segment { _id: string; name: string; description?: string; rules: RuleSet; cachedCount: number; updatedAt: string }
export interface CustomerImport {
  _id: string; fileName: string; fileKind: 'csv' | 'xlsx'; fileSize: number; headers: string[]; preview?: Record<string, string>[];
  suggestedMapping?: Record<string, string>; mapping?: Record<string, string>;
  status: 'uploaded' | 'queued' | 'processing' | 'completed' | 'failed' | 'cancelling' | 'cancelled';
  totalRows: number; processedRows: number; createdCount: number; updatedCount: number; skippedCount: number; errorCount: number;
  errors?: { row: number; field: string; message: string; value?: string }[]; failureReason?: string;
  createdBy?: { fullName: string }; createdAt: string; completedAt?: string;
}
/** GET /customers/files */
export interface ContactFile { _id: string; fileName: string; fileKind: 'csv' | 'xlsx'; status: CustomerImport['status']; createdAt: string; contacts: number }
export interface ContactFiles { total: number; withoutFile: number; files: ContactFile[] }
export interface Notification { _id: string; category: string; severity: 'info' | 'success' | 'warning' | 'error'; title: string; body?: string; link?: string; readAt?: string; createdAt: string }

export interface IntegrationField {
  key: string; label: string; secret?: boolean; required?: boolean; hint?: string; placeholder?: string;
  type?: 'text' | 'email' | 'url' | 'number' | 'select' | 'toggle' | 'date'; options?: { value: string; label: string }[]; advanced?: boolean;
}
export interface IntegrationPreset { key: string; label: string; values: Record<string, string | number | boolean>; note?: string; ask?: string[]; group?: 'mailbox' | 'service' }
/** POST /integrations/email/detect: mail server settings found from an email address. */
export interface MailSettings { preset: string; config: Record<string, string | number | boolean> }
export interface MailDetectResult { found: boolean; label?: string; message: string; warning?: boolean; smtp?: MailSettings; inbox?: MailSettings }
export interface IntegrationCatalogItem {
  provider: string; label: string; category: 'ai' | 'messaging' | 'email' | 'inbox' | 'social' | 'automation' | 'leads'; description: string; badge?: string;
  fields: IntegrationField[]; steps: { text: string; url?: string }[]; presets: IntegrationPreset[]; requirements: string[]; docsUrl?: string;
  multiAccount: boolean; oauth: boolean; accountKeyFrom?: string;
}
export interface Integration { id: string; provider: string; accountKey: string; label?: string; status: 'connected' | 'error' | 'expired' | 'disconnected' | 'pending'; config: Record<string, unknown>; maskedCredentials: Record<string, string>; tokenExpiresAt?: string; lastTestedAt?: string; lastError?: string; updatedAt: string }
export interface Conversation {
  _id: string; channel: 'whatsapp' | 'email'; status: 'open' | 'pending' | 'closed'; mode: 'ai' | 'human';
  customerId: Customer; assignedTo?: { _id: string; fullName: string } | null; lastMessageAt?: string; lastInboundAt?: string;
  lastMessagePreview?: string; lastDirection?: 'inbound' | 'outbound'; unreadCount: number; escalated?: { reason?: string; at?: string; messageId?: string; acknowledgedAt?: string; acknowledgedBy?: string }; summary?: string; intent?: string;
}
export interface Message {
  _id: string; conversationId: string; channel: 'whatsapp' | 'email'; direction: 'inbound' | 'outbound'; type: string; body?: string; subject?: string;
  template?: { name: string; language: string }; media?: { link?: string; id?: string; mimeType?: string; caption?: string; filename?: string; transcript?: string; description?: string };
  status: string; error?: { code?: string; message?: string }; source: string; sentBy?: { fullName: string } | null;
  ai?: { confidence?: number; intent?: string; sources?: string[]; draft?: boolean }; createdAt: string;
  /** The AI could not answer this customer message confidently: highlighted for the team (dashboard only). */
  needsHuman?: { reason?: string; at?: string };
  customerId?: { _id: string; fullName: string; phone?: string } | string;
}
/** DELETE /whatsapp/templates/:id: always deleted here; warning says when Meta's copy could not be removed. */
export interface TemplateDeleteResult { deleted: true; removedFromWhatsApp: boolean; warning?: string }

export interface WaTemplate { _id: string; name: string; language: string; category: string; status: string; /** instant: no review, ready at once, for 24-hour replies. */ source?: 'meta' | 'instant'; components: { type: string; text?: string; format?: string; buttons?: { type: string; text: string; url?: string }[] }[]; bodyVariableCount: number; rejectedReason?: string; lastSyncedAt?: string; providerId?: string; createdBy?: { _id: string; fullName: string } | null; canEdit?: boolean }
export interface EmailAccount { id: string; provider: string; accountKey: string; status: string; fromEmail?: string; lastError?: string; webhookUrl: string | null; isDefault?: boolean; personal?: boolean }
export interface EmailTemplate { _id: string; name: string; subject: string; html: string; text?: string; source?: string; design?: 'letter' | 'branded'; banner?: { title?: string; subtitle?: string; imageUrl?: string }; colors?: { main?: string; text?: string; background?: string }; preheader?: string; category: 'marketing' | 'transactional' | 'follow_up'; updatedAt: string; createdBy?: { _id: string; fullName: string } | null; canEdit?: boolean }
export interface Suppression { _id: string; channel: 'email' | 'whatsapp'; value: string; reason: string; note?: string; createdAt: string }
export type CampaignStatus = 'draft' | 'pending_approval' | 'changes_requested' | 'rejected' | 'scheduled' | 'running' | 'paused' | 'completed' | 'cancelled' | 'failed';
/** skipRisky: emails also skip addresses that may come back (dead ones are always skipped). */
export type CampaignAudience = { skipRisky?: boolean } & ({ type: 'all' } | { type: 'segment'; segmentId: string } | { type: 'rules'; rules: RuleSet } | { type: 'customers'; customerIds: string[] } | { type: 'file'; importIds: string[]; sentBefore?: 'yes' | 'no' });
export interface CampaignStats { targeted: number; queued: number; blocked: number; cancelled?: number; sent: number; delivered: number; read: number; failed: number; returned?: number; badEmail?: number; updatedAt?: string }
export interface Campaign {
  _id: string; organizationId: string; name: string; description?: string; channel: 'whatsapp' | 'email'; status: CampaignStatus; audience: CampaignAudience;
  content: { whatsapp?: unknown; email?: { subject?: string; html?: string; text?: string; templateId?: string } };
  purpose: 'marketing' | 'service'; scheduledAt?: string; respectQuietHours: boolean; deferredUntil?: string; throttlePerMinute: number; audienceSize?: number; stats?: CampaignStats;
  approvalId?: string; createdBy?: { fullName: string } | null; approvedBy?: { fullName: string } | null; launchedAt?: string; completedAt?: string; lastError?: string; autoPaused?: { reason?: string; at?: string }; createdAt: string; updatedAt: string;
}
export interface Approval {
  _id: string; type: string; resourceId: string; title: string; summary?: string; snapshot?: Record<string, unknown>; status: 'pending' | 'approved' | 'rejected' | 'changes_requested' | 'cancelled';
  requestedBy?: { _id: string; fullName: string; email: string } | null; decidedBy?: { fullName: string } | null; decidedAt?: string; decisionNote?: string;
  comments: { _id: string; userId?: { fullName: string } | null; body: string; at: string }[]; createdAt: string;
}
export interface KnowledgeDocument { _id: string; title: string; sourceType: 'file' | 'url' | 'text'; fileName?: string; fileKind?: string; url?: string; status: 'pending' | 'processing' | 'ready' | 'failed'; error?: string; enabled: boolean; tags: string[]; chunkCount: number; charCount: number; processedAt?: string; createdAt: string }
export interface AiSource { documentId: string; title: string; score: number; type?: 'knowledge' | 'trained' | 'memory' }
/** What the AI understood from the customer's message before answering. */
export interface MessageAnalysis { language?: string; intent?: string; summary?: string; questions: string[]; search: string[]; sentiment?: 'positive' | 'neutral' | 'negative'; urgency?: 'low' | 'normal' | 'high'; needsHuman?: boolean; reason?: string }
export type AiProviderId = 'openai' | 'gemini' | 'grok' | 'meta_ai' | 'ollama' | 'openai_compatible';
export type AiChoice = 'auto' | AiProviderId;
export type AiJob = 'reply' | 'chat' | 'vision' | 'embed' | 'transcribe';
export interface AiProviders {
  jobs: Record<AiJob, { provider: AiProviderId; label: string; model: string; source: 'integration' | 'platform' } | null>;
  available: { provider: AiProviderId; source: 'integration' | 'platform' }[];
  relearn: { knowledge: number; trained: number; model: string };
}
export interface ChatMemoryOverview { enabled: boolean; total: number; embedded: number; fromTeam: number; fromAi: number; /** Messages saved, sent and received. */ messages: number; learning: boolean; lastRunAt: string | null; error: string | null }
export interface ChatMemoryItem { _id: string; channel: 'whatsapp' | 'email'; question: string; answer: string; answeredBy?: { fullName: string } | null; answeredAt: string; used: number; learnedFrom?: 'team' | 'ai' }
export interface AiAnswer { interactionId: string; reply: string; intent: string; confidence: number; retrievalScore: number; escalate: boolean; escalationReason?: string; sources: AiSource[]; latencyMs: number; analysis?: MessageAnalysis }
export interface AiInteraction { _id: string; kind: string; input?: string; output?: string; intent?: string; confidence?: number; sources: AiSource[]; escalated?: boolean; escalationReason?: string; action?: string; model?: string; latencyMs?: number; feedback?: { rating: 'up' | 'down' }; error?: string; customerId?: { fullName: string } | null; conversationId?: string; createdAt: string }
export interface AiStats { days: number; interactions: number; autoSent: number; escalated: number; errors: number; escalationRate: number; avgConfidence: number | null; avgLatencyMs: number | null; tokens: { prompt: number; completion: number; embedding: number }; feedback: { up: number; down: number }; topIntents: { _id: string; n: number }[] }
export type ContentType = 'social_post' | 'whatsapp_message' | 'email_campaign' | 'ad_copy' | 'blog_post' | 'blog_outline' | 'offer' | 'subject_lines' | 'cta_variants' | 'hashtags';
export interface ContentVersion { n: number; source: 'ai' | 'human'; title?: string; body?: string; subject?: string; cta?: string; hashtags?: string[]; variants?: string[]; outline?: string[]; notes?: string; instructions?: string; warnings?: string[]; header?: string; footer?: string; buttons?: { type: 'URL' | 'QUICK_REPLY'; text: string; url?: string }[]; metaDescription?: string; slug?: string; createdBy?: { fullName: string } | null; createdAt: string }
export interface MarketingContent { _id: string; type: ContentType; title: string; brief: Record<string, string | undefined>; status: 'draft' | 'pending_approval' | 'changes_requested' | 'rejected' | 'approved' | 'used' | 'archived'; versions: ContentVersion[]; currentVersion: number; approvedVersion?: number; approvalId?: string; usedIn: { kind: string; id: string; at: string }[]; createdBy?: { fullName: string } | null; canEdit?: boolean; updatedAt: string; createdAt: string }
export type SocialProvider = 'facebook' | 'instagram' | 'linkedin' | 'tiktok';
export interface SocialAccount { provider: SocialProvider; accountKey: string; label: string; status: string; tokenExpiresAt?: string; lastError?: string }
export interface SocialTarget { _id: string; provider: SocialProvider; accountKey: string; accountLabel?: string; status: 'pending' | 'published' | 'failed'; externalId?: string; url?: string; error?: string; publishedAt?: string; metrics?: { likes?: number; comments?: number; shares?: number; updatedAt?: string } }
export interface SocialPost { _id: string; text: string; mediaUrl?: string; link?: string; targets: SocialTarget[]; status: string; scheduledAt?: string; publishedAt?: string; approvalId?: string; lastError?: string; createdBy?: { fullName: string } | null; createdAt: string }
export interface CalendarEntry { kind: 'social' | 'campaign'; id: string; title: string; status: string; date: string; platforms: string[] }

// ---------- Automation ----------
export type WorkflowStatus = 'draft' | 'active' | 'paused' | 'archived';
export type RunStatus = 'running' | 'waiting' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled';
export interface WfCondition { field: string; operator: string; value?: unknown }
export interface WfConditions { match: 'all' | 'any'; conditions: WfCondition[]; segmentId?: string }
export interface WfTrigger { type: string; config: Record<string, any> } // eslint-disable-line @typescript-eslint/no-explicit-any
export interface WfStep {
  id: string; name?: string; type: string; config: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  next?: string | null; onTrue?: string | null; onFalse?: string | null; onRejected?: string | null; continueOnError?: boolean;
}
export interface WfDefinition { trigger: WfTrigger; conditions?: WfConditions; steps: WfStep[] }
export interface Workflow {
  _id: string; name: string; description?: string; status: WorkflowStatus; draft: WfDefinition; draftUpdatedAt: string;
  publishedVersion: number; triggerType?: string; settings: { allowReentry: boolean; reentryCooldownHours: number };
  templateKey?: string; stats: { runs: number; completed: number; failed: number; lastRunAt?: string };
  createdAt: string; updatedAt: string;
  // detail only
  published?: { version: number; definition: WfDefinition; publishedAt: string; publishedBy?: string } | null;
  hasUnpublishedChanges?: boolean; hookUrl?: string; issues?: string[]; nextRunAt?: string | null; versionCount?: number;
  // list only
  draftTrigger?: string; stepCount?: number;
}
export interface WorkflowVersion { version: number; publishedAt: string; publishedBy?: string; note?: string; definition: WfDefinition; current: boolean }
export interface StepLog { stepId: string; type: string; name?: string; status: 'running' | 'success' | 'failed' | 'skipped' | 'waiting'; attempt: number; startedAt: string; finishedAt?: string; output?: unknown; error?: string }
export interface WorkflowRun {
  _id: string; workflowId: string; workflowName: string; version: number; status: RunStatus;
  customerId?: { _id: string; fullName: string; phone?: string; email?: string } | null;
  trigger: { type: string; eventKey: string; payload?: Record<string, unknown> };
  currentStepId?: string; failedStepId?: string; error?: string; resumeAt?: string; approvalId?: string; retries: number; depth: number;
  vars?: Record<string, unknown>; steps?: StepLog[]; definition?: WfDefinition; lastStep?: StepLog; stepCount?: number;
  startedAt: string; finishedAt?: string; createdAt: string; cancelledBy?: { fullName: string } | null; parentRunId?: string;
}
export interface WorkflowTemplate { key: string; letter: string; name: string; description: string; category: string; requirements: string[]; notes: string[]; preview: WfDefinition }
export interface AutomationStats {
  days: number; runs: Partial<Record<RunStatus, number>>; workflows: Partial<Record<WorkflowStatus, number>>;
  daily: ({ date: string } & Partial<Record<RunStatus, number>>)[]; topFailing: { workflowId: string; name: string; failed: number; lastError?: string }[];
}
export interface WorkflowHook { url: string; secret: string; signatureHeader: string; signatureFormat: string }

// ---------- Analytics & reports ----------
export interface ChannelStats { outbound: number; inbound: number; delivered: number; read: number; failed: number; blocked: number }
export interface AnalyticsOverview {
  days: number; timezone: string; generatedAt: string;
  customers: { total: number; newInPeriod: number; byLeadStatus: Record<string, number>; bySource: Record<string, number>; consent: { whatsappOptedIn: number; emailOptedIn: number; optedOut: number } };
  messages: { channels: Record<string, ChannelStats>; daily: { date: string; outbound: number; inbound: number; newCustomers: number }[] };
  conversations: { open: number; escalated: number; aiMode: number };
  campaigns: { byStatus: Record<string, number>; period: { targeted: number; sent: number; delivered: number; read: number; failed: number; blocked: number } };
  ai: { byAction: Record<string, number>; total: number; automationRate: number | null; escalationRate: number | null; avgConfidence: number | null; feedback: { up: number; down: number } };
  automation: { runsByStatus: Record<string, number> };
  social: { postsByStatus: Record<string, number> };
  work: { approvalsPending: number; tasksOpen: number; tasksOverdue: number };
}
export interface ReportType { type: string; label: string; description: string; columns: string[]; allowed: boolean }
export interface ReportRun { _id: string; type: string; from: string; to: string; status: 'running' | 'completed' | 'failed'; rows: number; bytes?: number; error?: string; createdAt: string; expiresAt: string; scheduledReportId?: { _id: string; name: string } | null; requestedBy?: { fullName: string } | null }
export interface ScheduledReport { _id: string; name: string; type: string; frequency: 'daily' | 'weekly' | 'monthly'; hour: number; recipients: { _id: string; fullName: string; email: string }[]; active: boolean; nextRunAt: string; lastRunAt?: string }

export interface SetupStep { key: string; title: string; hint: string; href: string; done: boolean; optional?: boolean }
export interface SetupStatus { steps: SetupStep[]; done: number; total: number; problems: { provider: string; label: string; account: string; message: string }[] }
export interface HistoryMessage {
  _id: string; channel: 'whatsapp' | 'email'; direction: 'inbound' | 'outbound'; type: string; body?: string; subject?: string;
  template?: { name: string; language: string }; status: string; error?: { code?: string; message?: string }; source: string;
  createdAt: string; sentAt?: string; conversationId?: string;
  customerId?: { _id: string; fullName: string; phone?: string; email?: string } | null;
  campaignId?: { _id: string; name: string } | null;
  /** Waiting because of a sending limit: when it goes out. */
  waitsUntil?: string;
}
/** GET /messaging/history/counts */
/** One person on one channel, with where things stand. */
export type PeopleShow = 'needs_reply' | 'replied' | 'no_reply' | 'waiting' | 'problem';
export interface HistoryPerson {
  id: string; channel: 'whatsapp' | 'email'; conversationId: string; customer: { _id: string; fullName: string; phone?: string; email?: string } | null;
  sent: number; received: number; waiting: number; notSent: number; lastAt: string; lastSentAt?: string | null; lastReceivedAt?: string | null;
  needs_reply: boolean; replied: boolean; no_reply: boolean; problem: boolean;
  last: { direction: 'inbound' | 'outbound'; status: string; source: string; error?: string; text: string } | null;
}
export interface HistoryCounts { all: number; done: number; pending: number; problem: number }

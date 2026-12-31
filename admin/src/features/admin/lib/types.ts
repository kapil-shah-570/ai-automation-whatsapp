import type { Role, User } from '@/types/api';

export interface TeamMember extends User {
  lastActiveAt: string | null;
  working: { openTasks: number; overdueTasks: number; openConversations: number; contacts: number };
  done: { actions: number; messagesSent: number; whatsappSent: number; emailsSent: number; bulkSent: number; tasksCompleted: number };
}

export interface AdminOverview {
  days: number;
  totals: {
    users: number; activeUsers: number; disabledUsers: number; activeLast24h: number;
    openTasks: number; overdueTasks: number; unassignedTasks: number; tasksCompleted: number;
    unassignedConversations: number; pendingApprovals: number; actions: number; messagesSent: number; whatsappSent: number; emailsSent: number;
  };
  team: TeamMember[];
}

export type ActivityKind = 'action' | 'customer' | 'message' | 'page';
export interface ActivityItem { at: string; kind: ActivityKind; title: string; detail?: string; link?: string; /** Tried, but refused or failed. */ failed?: boolean }
export interface UserActivity { user: User; items: ActivityItem[]; nextBefore: string | null }

export type SignupMethod = 'email' | 'google' | 'invitation' | 'setup';
export interface Signup {
  id: string; fullName: string; email: string; phone?: string; role: Role; status: string; emailVerified: boolean;
  organization: string; method: SignupMethod | null; googleLinked: boolean;
  createdAt: string; lastLoginAt: string | null; lastSeenAt: string | null; online: boolean;
  /** When an admin accepted or rejected the signup; null for older and invited accounts. */
  decidedAt: string | null; decidedBy: string | null; rejectReason: string | null;
  did: { connections: number; contacts: number; messages: number; campaigns: number; actions: number; pages: number };
}

export interface RolesInfo { roles: { key: Role; label: string; permissions: string[] }[]; assignable: Role[] }

// ---------- sending records ----------
export type Channel = 'whatsapp' | 'email';
export type SendKind = 'bulk' | 'direct' | 'automation' | 'ai' | 'system';
/** Counts for a set of messages. accepted = taken by WhatsApp / the email provider; delivered includes read. */
export interface SendSummary { total: number; accepted: number; delivered: number; read: number; failed: number; blocked: number; queued: number }
export interface UsagePerson {
  userId: string; name: string; userEmail?: string; role?: Role; status?: string;
  whatsapp: SendSummary; email: SendSummary; bulk: SendSummary; direct: SendSummary; campaigns: number; activeDays: number;
}
export interface UsageReport {
  from: string; to: string; timezone: string;
  history: { backfilledAt: string | null; since: string | null; lastRollupAt: string | null };
  totals: Record<Channel, SendSummary>;
  byKind: Partial<Record<SendKind, SendSummary>>;
  daily: { date: string; whatsapp: SendSummary; email: SendSummary }[];
  users: UsagePerson[];
}
export interface UsageRecord extends SendSummary { id: string; date: string; channel: Channel; kind: SendKind; campaigns: number; updatedAt: string }
export interface UserUsage extends UsageReport { records: UsageRecord[] }

type Person = { _id: string; fullName: string; email?: string } | null;
export interface BulkSend {
  _id: string; name: string; channel: Channel; status: string; purpose: string; audienceSize?: number;
  stats?: { targeted?: number; queued?: number; blocked?: number; sent?: number; delivered?: number; read?: number; failed?: number };
  launchedAt: string; completedAt?: string; sentBy: Person; approvedBy?: Person; lastError?: string;
}
export interface MessageRecord {
  _id: string; channel: Channel; status: string; source: string; kind: SendKind; type: string; subject?: string; body?: string;
  template?: { name?: string }; error?: { message?: string };
  campaignId?: { _id: string; name?: string } | null; customerId?: { _id: string; fullName?: string; phone?: string; email?: string } | null;
  sentByName: string; createdAt: string; sentAt?: string; deliveredAt?: string; readAt?: string; failedAt?: string;
}

// ---------- who is working, and whose data is whose ----------
export interface PresencePerson { id: string; fullName: string; email: string; role: Role; status: string; lastSeenAt: string | null; online: boolean; activeDays: number; minutes: number; minutesToday: number }
export interface Presence {
  timezone: string; days: number;
  totals: { users: number; activeAccounts: number; disabled: number; onlineNow: number; activeToday: number; activeThisWeek: number; activeInPeriod: number; neverSignedIn: number };
  byRole: Record<string, number>;
  daily: { date: string; activeUsers: number; minutes: number }[];
  people: PresencePerson[];
}
export interface DataPerson {
  id: string; fullName: string; email: string; role: Role; status: string; lastSeenAt: string | null;
  contactsCreated: number; contactsOwned: number; contactsFromImports: number; leadSearches: number; leadsFound: number; leadsAdded: number; lastLeadSearchAt: string | null; bulkSends: number; fileImports: number;
}
export interface DataInventory { totals: { contacts: number; unassignedContacts: number; leadSearches: number; leadsFound: number; leadsAdded: number; bulkSends: number; fileImports: number }; people: DataPerson[] }
export interface Platform {
  totals: { organizations: number; users: number; activeAccounts: number; onlineNow: number; activeLast24h: number; activeLast7d: number };
  organizations: { id: string; name: string; createdAt?: string; users: number; online: number; lastSeenAt: string | null }[];
}
export interface AdminLeadSearch {
  _id: string; keyword: string; location: string; source: string; status: string; createdAt: string; completedAt?: string;
  progress: { found: number; enriched: number; toEnrich: number }; createdBy?: { _id: string; fullName: string } | null; error?: string;
}

// ---------- accounts: one person's whole record ----------
export interface Work {
  emails: number; emailsNotSent: number; emailsWaiting: number; whatsapp: number; whatsappNotSent: number; whatsappWaiting: number;
  leadSearches: number; leadsFound: number; contactsAdded: number; bulkSends: number; fileImports: number; minutes: number;
}
/** Passwords are stored one-way: only whether one is set is known. */
export interface Account extends User { organization: string; hasPassword: boolean; passwordChangedAt: string | null; googleLinked: boolean; signupMethod?: SignupMethod; lastSeenAt?: string; online: boolean }
export interface AccountRow extends Account { work: Work }
export interface AccountDetail extends Account {
  sessions: number; timezone: string; firstDay: string; today: string;
  /** False for another organization: customers and message texts are left out. */
  ownOrganization: boolean;
  /** Why the login cannot be changed here; null when it can. */
  locked: string | null;
  totals: Record<'today' | 'week' | 'month' | 'year' | 'all', Work>;
}
export type WorkPeriod = 'day' | 'week' | 'month' | 'year';
export interface AccountWork { from: string; to: string; period: WorkPeriod; timezone: string; rows: ({ start: string } & Work)[]; totals: Work }
export type AccountMessage = MessageRecord & { /** The recipient and text belong to another organization. */ private?: boolean };

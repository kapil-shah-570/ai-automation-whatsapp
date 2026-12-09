export interface PageMeta { page: number; limit: number; total: number; pages: number }
export interface ApiEnvelope<T> { success: boolean; data?: T; meta?: PageMeta; error?: { code: string; message: string; details?: unknown } }

export type Role = 'super_admin' | 'org_admin' | 'marketing_manager' | 'support_agent' | 'employee' | 'viewer';
export interface User {
  id: string; organizationId: string; email: string; fullName: string; role: Role; status: 'active' | 'disabled';
  emailVerified: boolean; phone?: string; jobTitle?: string; lastLoginAt?: string; createdAt: string;
  notificationPreferences?: { inApp: boolean; email: boolean; categories: Record<string, boolean> };
}
export interface OrgSettings {
  timezone: string; defaultCountry: string; defaultLanguage: string;
  brand: { description: string; voice: string; targetAudience: string; objectives: string; website: string; competitors: string };
  approvals: Record<'bulkWhatsapp' | 'bulkEmail' | 'socialPublish' | 'aiPublicContent' | 'promotionalOffers' | 'sensitiveResponses', boolean>;
  messaging: { maxMessagesPerCustomerPerWeek: number; quietHoursStart: number; quietHoursEnd: number };
  ai: { autoReplyEnabled: boolean; confidenceThreshold: number; escalationKeywords: string[] };
}
export interface Me {
  user: User;
  organization: { id: string; name: string; slug: string; settings: OrgSettings };
  permissions: string[];
  multiTenant: boolean;
}

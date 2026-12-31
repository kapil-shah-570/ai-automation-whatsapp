export interface PageMeta { page: number; limit: number; total: number; pages: number }
export interface ApiEnvelope<T> { success: boolean; data?: T; meta?: PageMeta; error?: { code: string; message: string; details?: unknown } }

export type Role = 'super_admin' | 'org_admin' | 'marketing_manager' | 'support_agent' | 'employee' | 'viewer';
export interface User {
  id: string; organizationId: string; email: string; fullName: string; role: Role; status: 'active' | 'disabled' | 'pending' | 'rejected';
  emailVerified: boolean; phone?: string; jobTitle?: string; lastLoginAt?: string; createdAt: string;
}
export interface Me {
  user: User;
  organization: { id: string; name: string; slug: string };
  permissions: string[];
  multiTenant: boolean;
  /** The .env admin or a super admin: sees signups of every organization. */
  platformOwner?: boolean;
}
export interface Task {
  _id: string; title: string; description?: string; type: string; dueAt?: string; status: 'open' | 'done' | 'cancelled';
  customerId?: { _id: string; fullName: string } | null; assignedTo?: { _id: string; fullName: string } | null; createdAt: string;
}

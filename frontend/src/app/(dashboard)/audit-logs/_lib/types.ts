import type { Role, UserStatus } from '@/types/api';

export type AuditKind = 'signin' | 'people' | 'contacts' | 'messages' | 'ai' | 'other';
interface Person { id: string; name: string; email: string }
export interface AuditEntry {
  id: string; at: string; organization: string; person: Person | null; email: string | null;
  /** Whose account was changed, when it was not their own. */
  target: Person | null;
  action: string | null; kind: AuditKind; title: string; details: string; failed: boolean; ip: string | null;
}
export interface AuditPerson {
  id: string; fullName: string; email: string; role: Role; status: UserStatus; organization: string;
  online: boolean; lastSeenAt: string | null; signins: number; actions: number; failed: number; lastAt: string | null;
}

export const KIND_LABELS: Record<AuditKind, string> = {
  signin: 'Sign-ins and passwords', people: 'Team and accounts', contacts: 'Contacts, leads and tasks', messages: 'Messages and bulk sends', ai: 'AI and training', other: 'Settings, reports and other',
};

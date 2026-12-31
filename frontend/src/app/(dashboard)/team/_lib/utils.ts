import type { Role } from '@/types/api';

export interface RolesInfo { roles: { key: Role; label: string; permissions: string[] }[]; assignable: Role[] }

export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'cancelled';
export interface Invitation { id: string; email: string; role: Role; expiresAt: string; createdAt: string; acceptedAt: string | null; invitedBy: string | null; status: InvitationStatus }
/** Answer to sending an invitation. The link is given only when the email could not be sent. */
export interface SentInvitation { id: string; email: string; role: Role; expiresAt: string; inviteLink?: string; emailDelivered: boolean }

export interface SignupRequest {
  id: string; fullName: string; email: string; phone?: string; organization: string; method: string | null; createdAt: string;
  status: string; decidedAt: string | null; decidedBy: string | null; rejectReason: string | null;
}
export const METHOD_LABELS: Record<string, string> = { email: 'Email code', google: 'Google' };
export const roleLabel = (roles: RolesInfo | undefined, r: string) => roles?.roles.find((x) => x.key === r)?.label ?? r;

import type { Role } from '@/types/api';

export interface RolesInfo { roles: { key: Role; label: string; permissions: string[] }[]; assignable: Role[] }

export interface Invitation { id: string; email: string; role: Role; expiresAt: string; inviteLink?: string; emailDelivered?: boolean }

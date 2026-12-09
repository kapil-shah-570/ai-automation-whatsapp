export const ROLES = ['super_admin', 'org_admin', 'marketing_manager', 'support_agent', 'employee', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'org:manage', 'users:read', 'users:manage', 'settings:manage', 'audit:read', 'billing:manage',
  'customers:read', 'customers:write', 'customers:delete', 'customers:export', 'imports:manage', 'segments:manage',
  'campaigns:read', 'campaigns:write', 'campaigns:send',
  'whatsapp:manage', 'email:manage',
  'conversations:read', 'conversations:reply',
  'ai:use', 'knowledge:manage', 'marketing:use',
  'social:read', 'social:manage', 'social:publish',
  'automation:read', 'automation:manage',
  'approvals:read', 'approvals:decide',
  'analytics:read', 'reports:manage',
  'integrations:manage', 'notifications:read', 'tasks:manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const all = [...PERMISSIONS];
const read: Permission[] = ['customers:read', 'campaigns:read', 'conversations:read', 'social:read', 'automation:read', 'approvals:read', 'analytics:read', 'notifications:read', 'users:read'];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: all,
  org_admin: all,
  marketing_manager: [
    ...read, 'customers:write', 'customers:export', 'imports:manage', 'segments:manage', 'campaigns:write', 'campaigns:send',
    'ai:use', 'marketing:use', 'knowledge:manage', 'social:manage', 'social:publish', 'automation:manage', 'approvals:decide',
    'reports:manage', 'conversations:reply', 'tasks:manage',
  ],
  support_agent: [...read, 'customers:write', 'conversations:reply', 'ai:use', 'tasks:manage'],
  employee: [...read, 'customers:write', 'conversations:reply', 'tasks:manage'],
  viewer: read,
};

export const hasPermission = (role: Role, perm: Permission) => ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Admin', org_admin: 'Organization Admin', marketing_manager: 'Marketing Manager',
  support_agent: 'Customer Support Agent', employee: 'Employee', viewer: 'Viewer',
};
/** Roles a given role may assign to others. */
export const assignableRoles = (role: Role): Role[] =>
  role === 'super_admin' ? [...ROLES] : role === 'org_admin' ? ROLES.filter((r) => r !== 'super_admin') : [];

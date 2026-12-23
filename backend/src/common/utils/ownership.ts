import { Forbidden } from '../errors';
import { hasPermission, type Permission, type Role } from '../../modules/permissions/permissions';

export interface Actor { userId: string; role: Role }

/** Organization admins (and super admins) may manage what anyone in the company created. */
export const ADMIN_PERMISSION: Permission = 'users:manage';

/** Is this person the creator of the item, or an admin? Items from before creators were recorded count as the admin's only. */
export const ownsOrAdmin = (actor: Actor, createdBy: unknown, extraAdminPermission?: Permission) =>
  hasPermission(actor.role, ADMIN_PERMISSION) || (!!extraAdminPermission && hasPermission(actor.role, extraAdminPermission)) || (createdBy != null && String((createdBy as { _id?: unknown })._id ?? createdBy) === actor.userId);

/** Throws 403 unless the person created the item or is an admin. */
export const assertOwnsOrAdmin = (actor: Actor, createdBy: unknown, what: string, extraAdminPermission?: Permission) => {
  if (!ownsOrAdmin(actor, createdBy, extraAdminPermission)) throw Forbidden(`Only the person who created this ${what}, or an admin, can change or delete it`);
};

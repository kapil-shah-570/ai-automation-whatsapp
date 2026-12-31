import { UserModel, publicUser } from './user.model';
import { InvitationModel } from './invitation.model';
import { OrganizationModel } from '../organizations/organization.model';
import { BadRequest, Conflict, Forbidden, NotFound } from '../../common/errors';
import { escapeRegex, pageMeta, parseSort, toSkip } from '../../common/utils/pagination';
import { randomToken, sha256 } from '../../common/utils/crypto';
import { escapeHtml } from '../../common/utils/template';
import { sendSystemEmail } from '../../common/mailer/system-mailer';
import { env } from '../../config/env';
import { assignableRoles, type Role } from '../permissions/permissions';
import type { AuthContext } from '../../types/express';

export const listUsers = async (orgId: string, q: { page: number; limit: number; search?: string; role?: string; status?: string; sort?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.role) filter.role = q.role;
  if (q.status) filter.status = q.status;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ fullName: rx }, { email: rx }];
  }
  const [items, total] = await Promise.all([
    UserModel.find(filter).sort(parseSort(q.sort, ['fullName', 'email', 'createdAt', 'role'])).skip(toSkip(q)).limit(q.limit).lean(),
    UserModel.countDocuments(filter),
  ]);
  return { items: items.map(publicUser), meta: pageMeta(q, total) };
};

export const getUser = async (orgId: string, id: string) => {
  const u = await UserModel.findOne({ _id: id, organizationId: orgId }).lean();
  if (!u) throw NotFound('User');
  return publicUser(u);
};

export const updateUser = async (actor: AuthContext, id: string, patch: { role?: Role; status?: 'active' | 'disabled' }) => {
  if (id === actor.userId && (patch.role || patch.status === 'disabled')) throw BadRequest('You cannot change your own role or disable yourself');
  const target = await UserModel.findOne({ _id: id, organizationId: actor.orgId });
  if (!target) throw NotFound('User');
  // Accepting has its own steps (email to the person, who decided): it cannot be skipped by switching the status.
  if (patch.status && ['pending', 'rejected'].includes(target.status)) throw BadRequest('This signup was not accepted yet. Accept or reject it in Team & invitations → Signup requests.');
  const allowed = assignableRoles(actor.role);
  if (!allowed.includes(target.role as Role)) throw Forbidden('You cannot modify a user with this role');
  if (patch.role && !allowed.includes(patch.role)) throw Forbidden('You cannot assign this role');
  if (target.role === 'org_admin' && (patch.role && patch.role !== 'org_admin' || patch.status === 'disabled')) {
    const admins = await UserModel.countDocuments({ organizationId: actor.orgId, role: 'org_admin', status: 'active' });
    if (admins <= 1) throw BadRequest('Organization must keep at least one active admin');
  }
  Object.assign(target, patch);
  await target.save();
  return publicUser(target.toObject());
};

export const updateProfile = async (userId: string, patch: Record<string, unknown>) => {
  const set: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'notificationPreferences' && v && typeof v === 'object') {
      for (const [pk, pv] of Object.entries(v)) {
        if (pk === 'categories' && pv && typeof pv === 'object') for (const [ck, cv] of Object.entries(pv)) set[`notificationPreferences.categories.${ck}`] = cv;
        else set[`notificationPreferences.${pk}`] = pv;
      }
    } else if (v !== undefined) set[k] = v;
  }
  const u = await UserModel.findByIdAndUpdate(userId, { $set: set }, { returnDocument: 'after', runValidators: true }).lean();
  if (!u) throw NotFound('User');
  return publicUser(u);
};

const INVITE_MS = 7 * 86400_000;
const PENDING = { acceptedAt: null, revokedAt: null };

/** Emails the link. When email does not work, the link is returned so the admin can share it. */
const sendInvite = async (inv: { _id: unknown; email: string; role: string; expiresAt: Date; organizationId: unknown }, token: string) => {
  const org = await OrganizationModel.findById(inv.organizationId).lean();
  const link = `${env.APP_URL}/accept-invitation?token=${token}`;
  const mail = await sendSystemEmail(inv.email, `You're invited to ${org?.name ?? 'the team'}`, `<p>You have been invited to join <b>${escapeHtml(org?.name ?? 'the team')}</b>.</p><p><a href="${link}">Accept invitation</a> (valid 7 days)</p>`, `Accept invitation: ${link}`);
  return { id: String(inv._id), email: inv.email, role: inv.role, expiresAt: inv.expiresAt, emailDelivered: mail.delivered, ...(mail.delivered ? {} : { inviteLink: link }) };
};

export const inviteUser = async (actor: AuthContext, email: string, role: Role) => {
  if (!assignableRoles(actor.role).includes(role)) throw Forbidden('You cannot invite users with this role');
  if (await UserModel.exists({ email })) throw Conflict('A user with this email already exists');
  await InvitationModel.updateMany({ organizationId: actor.orgId, email, ...PENDING }, { revokedAt: new Date() });
  const token = randomToken();
  const inv = await InvitationModel.create({ organizationId: actor.orgId, email, role, tokenHash: sha256(token), invitedBy: actor.userId, expiresAt: new Date(Date.now() + INVITE_MS) });
  return sendInvite(inv, token);
};

/** A new link valid for another 7 days; the earlier link stops working. Also for invitations that ran out. */
export const resendInvitation = async (actor: AuthContext, id: string) => {
  const old = await InvitationModel.findOne({ _id: id, organizationId: actor.orgId, ...PENDING }).lean();
  if (!old) throw NotFound('Invitation');
  if (!assignableRoles(actor.role).includes(old.role as Role)) throw Forbidden('You cannot invite users with this role');
  if (await UserModel.exists({ email: old.email })) throw Conflict('A user with this email already exists');
  const token = randomToken();
  const inv = await InvitationModel.findOneAndUpdate({ _id: id, ...PENDING }, { tokenHash: sha256(token), expiresAt: new Date(Date.now() + INVITE_MS) }, { returnDocument: 'after' });
  if (!inv) throw NotFound('Invitation');
  return sendInvite(inv, token);
};

/** Every invitation, newest first, with what became of it. */
export const listInvitations = async (orgId: string) => {
  const rows = await InvitationModel.find({ organizationId: orgId }).sort({ createdAt: -1 }).limit(500).populate<{ invitedBy: { fullName?: string } | null }>('invitedBy', 'fullName').lean();
  const now = Date.now();
  return rows.map((i) => ({
    id: String(i._id), email: i.email, role: i.role, expiresAt: i.expiresAt, createdAt: i.createdAt, acceptedAt: i.acceptedAt ?? null, invitedBy: i.invitedBy?.fullName ?? null,
    status: i.acceptedAt ? 'accepted' : i.revokedAt ? 'cancelled' : i.expiresAt.getTime() <= now ? 'expired' : 'pending',
  }));
};

export const revokeInvitation = async (orgId: string, id: string) => {
  const r = await InvitationModel.updateOne({ _id: id, organizationId: orgId, acceptedAt: null }, { revokedAt: new Date() });
  if (!r.matchedCount) throw NotFound('Invitation');
};

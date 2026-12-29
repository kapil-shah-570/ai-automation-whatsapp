import { Types } from 'mongoose';
import { UserModel, publicUser } from '../users/user.model';
import { RefreshTokenModel } from '../auth/refresh-token.model';
import { AuditLogModel } from '../audit-logs/audit-log.model';
import { UserActivityModel } from '../user-activity/user-activity.model';
import { ActivityModel } from '../customers/activity.model';
import { CustomerModel } from '../customers/customer.model';
import { MessageModel } from '../conversations/message.model';
import { ConversationModel } from '../conversations/conversation.model';
import { TaskModel } from '../crm/task.model';
import { ApprovalModel } from '../approvals/approval.model';
import { notify } from '../notifications/notifications.service';
import { assignableRoles, type Role } from '../permissions/permissions';
import { BadRequest, Forbidden, NotFound } from '../../common/errors';
import type { AuthContext } from '../../types/express';
import { dayIn, orgTimezone, usageReport } from './usage.service';
import { CampaignModel } from '../campaigns/campaign.model';
import { CustomerImportModel } from '../customer-import/import.model';
import { LeadModel, LeadSearchModel } from '../lead-finder/lead.model';

const oid = (id: string) => new Types.ObjectId(id);
const countBy = (rows: { _id: unknown; n: number }[]) => new Map(rows.map((r) => [String(r._id), r.n]));

/**
 * Admin overview: org-wide numbers plus one row per team member showing what they are working on
 * (open/overdue tasks, assigned conversations and contacts) and what they did in the period (actions, messages, tasks done).
 */
export const teamOverview = async (orgId: string, days = 7) => {
  const org = oid(orgId);
  const now = new Date();
  const since = new Date(now.getTime() - days * 86400_000);
  const dayAgo = new Date(now.getTime() - 86400_000);

  const [users, actions, lastActions, messages, openTasks, overdueTasks, doneTasks, convos, customers, unassignedTasks, unassignedConvos, pendingApprovals] = await Promise.all([
    UserModel.find({ organizationId: org }).sort({ fullName: 1 }).lean(),
    AuditLogModel.aggregate([{ $match: { organizationId: org, actorId: { $ne: null }, createdAt: { $gte: since } } }, { $group: { _id: '$actorId', n: { $sum: 1 } } }]),
    AuditLogModel.aggregate([{ $match: { organizationId: org, actorId: { $ne: null } } }, { $group: { _id: '$actorId', at: { $max: '$createdAt' } } }]),
    MessageModel.aggregate([{ $match: { organizationId: org, direction: 'outbound', sentBy: { $ne: null }, createdAt: { $gte: since } } }, { $group: { _id: '$sentBy', n: { $sum: 1 } } }]),
    TaskModel.aggregate([{ $match: { organizationId: org, status: 'open', assignedTo: { $ne: null } } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }]),
    TaskModel.aggregate([{ $match: { organizationId: org, status: 'open', assignedTo: { $ne: null }, dueAt: { $lt: now } } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }]),
    TaskModel.aggregate([{ $match: { organizationId: org, status: 'done', assignedTo: { $ne: null }, completedAt: { $gte: since } } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }]),
    ConversationModel.aggregate([{ $match: { organizationId: org, status: { $in: ['open', 'pending'] }, assignedTo: { $ne: null } } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }]),
    CustomerModel.aggregate([{ $match: { organizationId: org, archivedAt: null, assignedTo: { $ne: null } } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }]),
    TaskModel.countDocuments({ organizationId: org, status: 'open', assignedTo: null }),
    ConversationModel.countDocuments({ organizationId: org, status: { $in: ['open', 'pending'] }, assignedTo: null }),
    ApprovalModel.countDocuments({ organizationId: org, status: 'pending' }),
  ]);

  // WhatsApp/email per person, bulk sends included (credited to whoever launched the campaign), from the daily usage records.
  const tz = await orgTimezone(orgId);
  const usage = await usageReport(orgId, { from: dayIn(since, tz), to: dayIn(now, tz) });
  const sentBy = new Map(usage.users.map((u) => [u.userId, u]));
  const m = { actions: countBy(actions), messages: countBy(messages), open: countBy(openTasks), overdue: countBy(overdueTasks), done: countBy(doneTasks), convos: countBy(convos), customers: countBy(customers) };
  const lastAction = new Map(lastActions.map((r: { _id: unknown; at: Date }) => [String(r._id), r.at]));
  const team = users.map((u) => {
    const id = String(u._id);
    const last = [u.lastLoginAt, lastAction.get(id)].filter(Boolean).map((d) => new Date(d as Date).getTime());
    return {
      ...publicUser(u),
      lastActiveAt: last.length ? new Date(Math.max(...last)) : null,
      working: { openTasks: m.open.get(id) ?? 0, overdueTasks: m.overdue.get(id) ?? 0, openConversations: m.convos.get(id) ?? 0, contacts: m.customers.get(id) ?? 0 },
      done: { actions: m.actions.get(id) ?? 0, messagesSent: m.messages.get(id) ?? 0, whatsappSent: sentBy.get(id)?.whatsapp.total ?? 0, emailsSent: sentBy.get(id)?.email.total ?? 0, bulkSent: sentBy.get(id)?.bulk.total ?? 0, tasksCompleted: m.done.get(id) ?? 0 },
    };
  });
  const sum = (map: Map<string, number>) => [...map.values()].reduce((a, b) => a + b, 0);
  return {
    days,
    totals: {
      users: users.length,
      activeUsers: users.filter((u) => u.status === 'active').length,
      disabledUsers: users.filter((u) => u.status === 'disabled').length,
      activeLast24h: team.filter((u) => u.lastActiveAt && u.lastActiveAt >= dayAgo).length,
      openTasks: sum(m.open) + unassignedTasks,
      overdueTasks: await TaskModel.countDocuments({ organizationId: org, status: 'open', dueAt: { $lt: now } }),
      unassignedTasks,
      tasksCompleted: sum(m.done),
      unassignedConversations: unassignedConvos,
      pendingApprovals,
      actions: sum(m.actions),
      messagesSent: sum(m.messages),
      whatsappSent: usage.totals.whatsapp.total,
      emailsSent: usage.totals.email.total,
    },
    team,
  };
};

export const ACTIVITY_KINDS = ['action', 'customer', 'message', 'page'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export interface ActivityItem { at: Date; kind: ActivityKind; title: string; detail?: string; link?: string; /** Tried, but refused or failed. */ failed?: boolean }

const AUTH_TITLES: Record<string, string> = {
  'user.password_set_by_admin': 'Set a new password for someone', 'user.account_changed_by_admin': 'Changed someone\'s account', 'user.reset_link_sent_by_admin': 'Sent someone a password reset link',
  'auth.register': 'Signed up', 'auth.invitation_accepted': 'Joined through an invitation', 'auth.login': 'Signed in', 'auth.login_failed': 'Failed sign-in attempt',
  'auth.logout': 'Signed out', 'auth.logout_all': 'Signed out of all devices', 'auth.google_linked': 'Linked a Google account',
  'auth.password_changed': 'Changed password', 'auth.password_reset': 'Reset password', 'auth.password_reset_requested': 'Password reset requested',
};

/**
 * One person's timeline, newest first: audited actions, contact entries, messages sent, pages opened and refused attempts.
 * `hideContents` leaves out customer names, message texts and action details (for viewers outside the organization).
 */
export const userActivity = async (orgId: string, userId: string, q: { limit: number; before?: Date; kind?: ActivityKind; hideContents?: boolean }) => {
  const user = await UserModel.findOne({ _id: userId, organizationId: orgId }).lean();
  if (!user) throw NotFound('User');
  const at = q.before ? { createdAt: { $lt: q.before } } : {};
  const want = (...kinds: ActivityKind[]) => !q.kind || kinds.includes(q.kind);
  // Failed sign-ins and reset requests have no actor: they are about this account, not proven to be by this person.
  const aboutAccount = { organizationId: orgId, resourceType: 'user', resourceId: userId, action: { $in: ['auth.login_failed', 'auth.password_reset_requested'] }, ...at };
  const [audits, attempts, acts, msgs, recorded] = await Promise.all([
    want('action') ? AuditLogModel.find({ organizationId: orgId, actorId: userId, ...at }).sort({ createdAt: -1 }).limit(q.limit).lean() : [],
    want('action') ? AuditLogModel.find(aboutAccount).sort({ createdAt: -1 }).limit(q.limit).lean() : [],
    want('customer') ? ActivityModel.find({ organizationId: orgId, actorId: userId, ...at }).sort({ createdAt: -1 }).limit(q.limit).populate('customerId', 'fullName').lean() : [],
    want('message') ? MessageModel.find({ organizationId: orgId, sentBy: userId, direction: 'outbound', ...at }).sort({ createdAt: -1 }).limit(q.limit).select('channel subject body status customerId conversationId createdAt').populate('customerId', 'fullName').lean() : [],
    want('action', 'page') ? UserActivityModel.find({ organizationId: orgId, userId, ...(q.kind === 'action' || q.kind === 'page' ? { kind: q.kind } : {}), ...at }).sort({ createdAt: -1 }).limit(q.limit).lean() : [],
  ]);
  const hide = !!q.hideContents;
  const name = (c: unknown) => (!hide && c && typeof c === 'object' && 'fullName' in c ? String((c as { fullName: string }).fullName) : undefined);
  const auditDetail = (a: (typeof audits)[number]) => {
    if (a.action.startsWith('auth.')) {
      const m = (a.metadata ?? {}) as { method?: string; reason?: string };
      return [m.method && `with ${({ google: 'Google', password: 'password', email: 'an email code', setup: 'the server settings' } as Record<string, string>)[m.method] ?? m.method}`, m.reason, a.ip && `IP ${a.ip}`].filter(Boolean).join(' · ');
    }
    return [a.resourceType, !hide && a.metadata ? JSON.stringify(a.metadata).slice(0, 200) : ''].filter(Boolean).join(' · ');
  };
  // Contact entry titles can hold what was typed (e.g. a task's title), so outsiders see only the type.
  const items: ActivityItem[] = [
    ...[...audits, ...attempts].map((a) => ({ at: a.createdAt as Date, kind: 'action' as const, title: AUTH_TITLES[a.action] ?? a.action.replace(/[._]/g, ' '), detail: auditDetail(a), ...(a.action === 'auth.login_failed' ? { failed: true } : {}) })),
    ...acts.map((a) => ({ at: a.createdAt as Date, kind: 'customer' as const, title: hide ? `Contact: ${a.type.replace(/_/g, ' ')}` : a.title, detail: hide ? undefined : [name(a.customerId), a.body?.slice(0, 200)].filter(Boolean).join(' · '), link: !hide && a.customerId ? `/customers/${(a.customerId as { _id?: unknown })._id ?? a.customerId}` : undefined })),
    ...msgs.map((mm) => ({ at: mm.createdAt as Date, kind: 'message' as const, title: `${mm.channel === 'email' ? 'Email' : 'WhatsApp'} sent${name(mm.customerId) ? ` to ${name(mm.customerId)}` : ''} (${mm.status})`, detail: hide ? undefined : (mm.subject ?? mm.body ?? '').replace(/<[^>]+>/g, ' ').slice(0, 200), link: hide ? undefined : `/conversations?id=${mm.conversationId}` })),
    ...recorded.map((r) => ({ at: r.createdAt as Date, kind: r.kind, title: r.title, detail: r.failed ? `Did not go through (${r.status})` : undefined, ...(r.failed ? { failed: true } : {}) })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, q.limit);
  return { user: publicUser(user), items, nextBefore: items.length === q.limit ? items.at(-1)!.at : null };
};

const assertManageable = async (actor: AuthContext, userId: string) => {
  if (userId === actor.userId) throw BadRequest('Use "Sign out of all devices" in your own settings instead');
  const target = await UserModel.findOne({ _id: userId, organizationId: actor.orgId });
  if (!target) throw NotFound('User');
  if (!assignableRoles(actor.role).includes(target.role as Role)) throw Forbidden('You cannot manage a user with this role');
  return target;
};

/** Ends every session of a user immediately: refresh tokens are revoked and existing access tokens stop working. */
export const signOutUser = async (actor: AuthContext, userId: string) => {
  const target = await assertManageable(actor, userId);
  const now = new Date();
  const r = await RefreshTokenModel.updateMany({ userId, revokedAt: null }, { revokedAt: now });
  target.set({ sessionsRevokedAt: now });
  await target.save();
  return { sessionsEnded: r.modifiedCount };
};

/** Moves a person's open work to someone else, e.g. before they go on leave or are disabled. */
export const handOverWork = async (actor: AuthContext, fromId: string, toId: string, what: { tasks: boolean; conversations: boolean; contacts: boolean }) => {
  if (fromId === toId) throw BadRequest('Choose a different person to hand the work to');
  const [from, to] = await Promise.all([
    UserModel.findOne({ _id: fromId, organizationId: actor.orgId }).lean(),
    UserModel.findOne({ _id: toId, organizationId: actor.orgId, status: 'active' }).lean(),
  ]);
  if (!from) throw NotFound('User');
  if (!to) throw BadRequest('The person receiving the work must be an active team member');
  const org = actor.orgId;
  const [tasks, conversations, contacts] = await Promise.all([
    what.tasks ? TaskModel.updateMany({ organizationId: org, assignedTo: fromId, status: 'open' }, { assignedTo: toId, reminderSentAt: null }) : null,
    what.conversations ? ConversationModel.updateMany({ organizationId: org, assignedTo: fromId, status: { $in: ['open', 'pending'] } }, { assignedTo: toId }) : null,
    what.contacts ? CustomerModel.updateMany({ organizationId: org, assignedTo: fromId }, { assignedTo: toId }) : null,
  ]);
  const moved = { tasks: tasks?.modifiedCount ?? 0, conversations: conversations?.modifiedCount ?? 0, contacts: contacts?.modifiedCount ?? 0 };
  if (moved.tasks + moved.conversations + moved.contacts > 0) {
    await notify({ organizationId: org, userIds: [toId], category: 'system', title: `You received ${from.fullName}'s work`, body: `${moved.tasks} tasks, ${moved.conversations} conversations, ${moved.contacts} contacts`, link: '/dashboard' });
  }
  return moved;
};

/** Bulk task control for admins: reassign, complete, cancel or reopen many tasks at once. */
export const bulkTasks = async (orgId: string, input: { ids: string[]; action: 'reassign' | 'complete' | 'cancel' | 'reopen'; assignedTo?: string | null }) => {
  const filter = { organizationId: orgId, _id: { $in: input.ids } };
  let update: Record<string, unknown>;
  switch (input.action) {
    case 'reassign':
      if (input.assignedTo && !(await UserModel.exists({ _id: input.assignedTo, organizationId: orgId, status: 'active' }))) throw BadRequest('Assignee must be an active team member');
      update = input.assignedTo ? { assignedTo: input.assignedTo, reminderSentAt: null } : { $unset: { assignedTo: 1 } };
      break;
    case 'complete': update = { status: 'done', completedAt: new Date() }; break;
    case 'cancel': update = { status: 'cancelled' }; break;
    case 'reopen': update = { status: 'open', $unset: { completedAt: 1 } }; break;
  }
  const r = await TaskModel.updateMany(filter, update);
  if (input.action === 'reassign' && input.assignedTo && r.modifiedCount) {
    await notify({ organizationId: orgId, userIds: [input.assignedTo], category: 'system', title: `${r.modifiedCount} task(s) assigned to you`, link: '/dashboard' });
  }
  return { matched: r.matchedCount, modified: r.modifiedCount };
};

/**
 * What each person owns and has made: kept apart per person so an admin can see exactly whose data is whose.
 * Contacts created/owned, Lead Finder searches and leads, contacts added from leads, bulk sends and file imports.
 */
export const dataInventory = async (orgId: string) => {
  const org = oid(orgId);
  const live = { organizationId: org, archivedAt: null };
  const [users, created, owned, searches, leadsAdded, campaigns, imports, importedRows] = await Promise.all([
    UserModel.find({ organizationId: org }).sort({ fullName: 1 }).select('fullName email role status lastSeenAt').lean(),
    CustomerModel.aggregate([{ $match: { ...live, createdBy: { $ne: null } } }, { $group: { _id: '$createdBy', n: { $sum: 1 } } }]),
    CustomerModel.aggregate([{ $match: { ...live, assignedTo: { $ne: null } } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }]),
    LeadSearchModel.aggregate([{ $match: { organizationId: org } }, { $group: { _id: '$createdBy', n: { $sum: 1 }, found: { $sum: '$progress.found' }, last: { $max: '$createdAt' } } }]),
    LeadModel.aggregate([
      { $match: { organizationId: org, status: 'imported' } },
      { $lookup: { from: 'leadsearches', localField: 'searchId', foreignField: '_id', as: 's', pipeline: [{ $project: { createdBy: 1 } }] } },
      { $group: { _id: { $first: '$s.createdBy' }, n: { $sum: 1 } } },
    ]),
    CampaignModel.aggregate([{ $match: { organizationId: org, launchedAt: { $ne: null } } }, { $group: { _id: { $ifNull: ['$launchedBy', '$createdBy'] }, n: { $sum: 1 } } }]),
    CustomerImportModel.aggregate([{ $match: { organizationId: org } }, { $group: { _id: '$createdBy', n: { $sum: 1 } } }]),
    CustomerModel.aggregate([{ $match: { ...live, source: 'import', createdBy: { $ne: null } } }, { $group: { _id: '$createdBy', n: { $sum: 1 } } }]),
  ]);
  const m = { created: countBy(created), owned: countBy(owned), leadsAdded: countBy(leadsAdded), campaigns: countBy(campaigns), imports: countBy(imports), importedRows: countBy(importedRows) };
  const s = new Map(searches.map((r: { _id: unknown; n: number; found: number; last: Date }) => [String(r._id), r]));
  const people = users.map((u) => {
    const id = String(u._id);
    return {
      id, fullName: u.fullName, email: u.email, role: u.role, status: u.status, lastSeenAt: u.lastSeenAt ?? null,
      contactsCreated: m.created.get(id) ?? 0, contactsOwned: m.owned.get(id) ?? 0, contactsFromImports: m.importedRows.get(id) ?? 0,
      leadSearches: s.get(id)?.n ?? 0, leadsFound: s.get(id)?.found ?? 0, leadsAdded: m.leadsAdded.get(id) ?? 0, lastLeadSearchAt: s.get(id)?.last ?? null,
      bulkSends: m.campaigns.get(id) ?? 0, fileImports: m.imports.get(id) ?? 0,
    };
  });
  const sum = (k: keyof (typeof people)[number]) => people.reduce((a, p) => a + (typeof p[k] === 'number' ? (p[k] as number) : 0), 0);
  return {
    totals: {
      contacts: await CustomerModel.countDocuments(live),
      unassignedContacts: await CustomerModel.countDocuments({ ...live, assignedTo: null }),
      leadSearches: sum('leadSearches'), leadsFound: sum('leadsFound'), leadsAdded: sum('leadsAdded'), bulkSends: sum('bulkSends'), fileImports: sum('fileImports'),
    },
    people,
  };
};

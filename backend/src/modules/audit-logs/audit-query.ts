import { Types } from 'mongoose';
import { AuditLogModel } from './audit-log.model';
import { actionsNamed, auditDetails, describeAudit, kindFilter, kindOf, type AuditKind } from './audit-describe';
import { UserActivityModel } from '../user-activity/user-activity.model';
import { UserModel } from '../users/user.model';
import { OrganizationModel } from '../organizations/organization.model';
import { csvCell } from '../customers/customers.export';
import { ONLINE_WINDOW_MS } from '../admin/presence.service';
import { NotFound } from '../../common/errors';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';
import type { AuthContext } from '../../types/express';

/*
 * Reading the audit log. Organization admins see their own organization. The platform owner sees every organization,
 * but there the details of an entry (they can name customers) stay private to that organization.
 * Entries come from two places: the audit log, and recorded actions that have no audit entry of their own.
 */
export interface LogQuery { userId?: string; kind?: AuditKind; result?: 'ok' | 'failed'; from?: Date; to?: Date; search?: string }
interface Range { from?: Date; to?: Date }
type Match = Record<string, unknown>;
const FAILED = 'auth.login_failed';

const scope = (a: AuthContext): Match => (a.platformOwner ? {} : { organizationId: new Types.ObjectId(a.orgId) });
const during = (q: Range): Match => (q.from || q.to ? { createdAt: { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) } } : {});

const matches = async (actor: AuthContext, q: LogQuery): Promise<{ audits: Match; actions: Match }> => {
  const audits: Match[] = [scope(actor), during(q)];
  const actions: Match[] = [scope(actor), during(q), { kind: 'action' }];
  if (q.userId) {
    const u = await UserModel.findOne({ _id: q.userId, ...scope(actor) }).select('organizationId').lean();
    if (!u) throw NotFound('User');
    // What they did, and what was done to their account (role changes, failed sign-ins).
    audits.push({ $or: [{ actorId: u._id }, { organizationId: u.organizationId, resourceType: 'user', resourceId: String(u._id) }] });
    actions.push({ userId: u._id });
  }
  if (q.kind) {
    const [action, path] = kindFilter(q.kind);
    audits.push({ action });
    actions.push({ path });
  }
  if (q.result) {
    audits.push({ action: q.result === 'failed' ? FAILED : { $ne: FAILED } });
    actions.push({ failed: q.result === 'failed' ? true : { $ne: true } });
  }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    const ids = (await UserModel.find({ ...scope(actor), $or: [{ fullName: rx }, { email: rx }] }).select('_id').limit(200).lean()).map((u) => u._id);
    audits.push({ $or: [{ action: rx }, { action: { $in: actionsNamed(q.search) } }, { actorEmail: rx }, { actorId: { $in: ids } }] });
    actions.push({ $or: [{ title: rx }, { userId: { $in: ids } }] });
  }
  return { audits: { $and: audits }, actions: { $and: actions } };
};

type Row = { _id: Types.ObjectId; organizationId: Types.ObjectId; createdAt: Date; ip?: string } & Partial<{
  actorId: Types.ObjectId; actorEmail: string; action: string; resourceType: string; resourceId: string; metadata: unknown;
  userId: Types.ObjectId; title: string; path: string; status: number; failed: boolean;
}>;

const read = async (actor: AuthContext, q: LogQuery, skip: number, limit: number) => {
  const m = await matches(actor, q);
  // Each side is cut to what the page can need before the two are put together, so its index does the work.
  const newest = [{ $sort: { createdAt: -1 as const } }, { $limit: skip + limit }];
  const rows = await AuditLogModel.aggregate<Row>([
    { $match: m.audits }, ...newest,
    { $unionWith: { coll: UserActivityModel.collection.name, pipeline: [{ $match: m.actions }, ...newest] } },
    { $sort: { createdAt: -1, _id: -1 } }, { $skip: skip }, { $limit: limit },
  ]);
  const about = (r: Row) => (r.resourceType === 'user' && Types.ObjectId.isValid(r.resourceId ?? '') ? String(r.resourceId) : '');
  const ids = [...new Set(rows.flatMap((r) => [String(r.actorId ?? r.userId ?? ''), about(r)]).filter(Boolean))];
  const [users, orgs] = await Promise.all([
    UserModel.find({ _id: { $in: ids } }).select('fullName email').lean(),
    OrganizationModel.find({ _id: { $in: rows.map((r) => r.organizationId) } }).select('name').lean(),
  ]);
  const person = new Map(users.map((u) => [String(u._id), { id: String(u._id), name: u.fullName, email: u.email }]));
  const orgName = new Map(orgs.map((o) => [String(o._id), o.name]));
  const items = rows.map((r) => {
    const who = String(r.actorId ?? r.userId ?? '');
    const target = about(r);
    const own = String(r.organizationId) === actor.orgId;
    return {
      id: String(r._id), at: r.createdAt, organization: orgName.get(String(r.organizationId)) ?? 'Deleted organization',
      person: person.get(who) ?? null,
      /** Shown when the person is unknown: a tried sign-in is not proven to be the owner of the account. */
      email: r.actorEmail ?? null,
      /** Whose account was changed, when it was not their own. */
      target: target && target !== who ? person.get(target) ?? null : null,
      action: r.action ?? null, kind: kindOf(r.action, r.path),
      title: r.action ? describeAudit(r.action) : r.title ?? '',
      details: r.action ? (own || r.action.startsWith('auth.') ? auditDetails(r.metadata) : '') : r.failed ? `Did not go through (${r.status})` : '',
      failed: r.action === FAILED || !!r.failed, ip: r.ip ?? null,
    };
  });
  return { items, m };
};

export const listAuditLogs = async (actor: AuthContext, q: LogQuery & { page: number; limit: number }) => {
  const { items, m } = await read(actor, q, toSkip(q), q.limit);
  const [a, b] = await Promise.all([AuditLogModel.countDocuments(m.audits), UserActivityModel.countDocuments(m.actions)]);
  return { items, meta: pageMeta(q, a + b) };
};

const EXPORT_MAX = 10_000;
export const auditLogsCsv = async (actor: AuthContext, q: LogQuery) => {
  const { items } = await read(actor, q, 0, EXPORT_MAX);
  return [['Time (UTC)', 'Person', 'Email', 'Organization', 'What happened', 'To whom', 'Details', 'Result', 'IP address'],
    ...items.map((i) => [i.at.toISOString(), i.person?.name ?? (i.email ? 'Not signed in' : 'System'), i.person?.email ?? i.email ?? '', i.organization, i.title, i.target ? `${i.target.name} (${i.target.email})` : '', i.details, i.failed ? 'Failed' : 'OK', i.ip ?? '']),
  ].map((r) => r.map(csvCell).join(',')).join('\n');
};

/** Everyone the admin may see, last seen first, with what the log holds about each in the chosen days. */
export const auditPeople = async (actor: AuthContext, q: Range & { page: number; limit: number; search?: string }) => {
  const filter: Match = { ...scope(actor) };
  if (q.search) { const rx = new RegExp(escapeRegex(q.search), 'i'); filter.$or = [{ fullName: rx }, { email: rx }]; }
  const [users, total] = await Promise.all([
    UserModel.find(filter).sort({ lastSeenAt: -1, _id: -1 }).skip(toSkip(q)).limit(q.limit).lean(),
    UserModel.countDocuments(filter),
  ]);
  const ids = users.map((u) => u._id);
  const orgIds = users.map((u) => u.organizationId);
  const inOrgs = { organizationId: { $in: orgIds }, ...during(q) };
  const one = (cond: unknown) => ({ $sum: { $cond: [cond, 1, 0] } });
  type Count = { _id: unknown; signins?: number; actions?: number; failed?: number; last?: Date };
  const [audits, attempts, acts, orgs] = await Promise.all([
    AuditLogModel.aggregate<Count>([{ $match: { actorId: { $in: ids }, ...(actor.platformOwner ? during(q) : inOrgs) } }, { $group: { _id: '$actorId', signins: one({ $eq: ['$action', 'auth.login'] }), actions: one({ $not: [{ $regexMatch: { input: '$action', regex: /^auth\./ } }] }), last: { $max: '$createdAt' } } }]),
    AuditLogModel.aggregate<Count>([{ $match: { ...inOrgs, resourceType: 'user', resourceId: { $in: ids.map(String) }, action: FAILED } }, { $group: { _id: '$resourceId', failed: { $sum: 1 } } }]),
    UserActivityModel.aggregate<Count>([{ $match: { ...inOrgs, userId: { $in: ids }, kind: 'action' } }, { $group: { _id: '$userId', actions: one({ $ne: ['$failed', true] }), failed: one({ $eq: ['$failed', true] }), last: { $max: '$createdAt' } } }]),
    OrganizationModel.find({ _id: { $in: orgIds } }).select('name').lean(),
  ]);
  const orgName = new Map(orgs.map((o) => [String(o._id), o.name]));
  const by = [audits, attempts, acts].map((rows) => new Map(rows.map((r) => [String(r._id), r])));
  return {
    items: users.map((u) => {
      const mine = by.flatMap((m) => m.get(String(u._id)) ?? []);
      const sum = (k: 'signins' | 'actions' | 'failed') => mine.reduce((n, r) => n + (r[k] ?? 0), 0);
      const last = Math.max(0, ...mine.map((r) => r.last?.getTime() ?? 0));
      return {
        id: String(u._id), fullName: u.fullName, email: u.email, role: u.role, status: u.status, organization: orgName.get(String(u.organizationId)) ?? 'Deleted organization',
        online: !!u.lastSeenAt && u.lastSeenAt.getTime() >= Date.now() - ONLINE_WINDOW_MS, lastSeenAt: u.lastSeenAt ?? null,
        signins: sum('signins'), actions: sum('actions'), failed: sum('failed'), lastAt: last ? new Date(last) : null,
      };
    }),
    meta: pageMeta(q, total),
  };
};

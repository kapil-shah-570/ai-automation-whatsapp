import { Types } from 'mongoose';
import { UserModel } from '../users/user.model';
import { OrganizationModel } from '../organizations/organization.model';
import { AuditLogModel } from '../audit-logs/audit-log.model';
import { UserActivityModel } from '../user-activity/user-activity.model';
import { CustomerModel } from '../customers/customer.model';
import { MessageModel } from '../conversations/message.model';
import { CampaignModel } from '../campaigns/campaign.model';
import { IntegrationModel } from '../integrations/integration.model';
import { NotFound } from '../../common/errors';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';
import { userActivity, type ActivityKind } from './admin.service';
import { ONLINE_WINDOW_MS } from './presence.service';

type Count = { _id: unknown; n: number };
const toMap = (rows: Count[]) => new Map(rows.map((r) => [String(r._id), r.n]));

/** Everyone who made an account, newest first, with what each has and has not done yet. Whole platform. */
export const listSignups = async (q: { page: number; limit: number; search?: string; method?: string; status?: string }) => {
  const filter: Record<string, unknown> = {};
  // Accounts made before the method was recorded have none.
  if (q.method) filter.signupMethod = q.method === 'unknown' ? null : q.method;
  if (q.status) filter.status = q.status;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    const orgs = await OrganizationModel.find({ name: rx }).select('_id').limit(200).lean();
    filter.$or = [{ fullName: rx }, { email: rx }, { phone: rx }, { organizationId: { $in: orgs.map((o) => o._id) } }];
  }
  const day = 86400_000;
  const since = (days: number) => UserModel.countDocuments({ createdAt: { $gte: new Date(Date.now() - days * day) } });
  const [users, total, today, week, pending] = await Promise.all([
    UserModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(toSkip(q)).limit(q.limit).lean(),
    UserModel.countDocuments(filter), since(1), since(7), UserModel.countDocuments({ status: 'pending' }),
  ]);
  const ids = users.map((u) => u._id);
  const orgIds = users.map((u) => u.organizationId);
  // organizationId is in every match so the existing per-organization indexes are used.
  const mine = (field: string) => ({ organizationId: { $in: orgIds }, [field]: { $in: ids } });
  const [orgs, connected, contacts, messages, campaigns, audits, acts] = await Promise.all([
    OrganizationModel.find({ _id: { $in: orgIds } }).select('name').lean(),
    IntegrationModel.aggregate<Count>([{ $match: { organizationId: { $in: orgIds }, status: 'connected' } }, { $group: { _id: '$organizationId', n: { $sum: 1 } } }]),
    CustomerModel.aggregate<Count>([{ $match: mine('createdBy') }, { $group: { _id: '$createdBy', n: { $sum: 1 } } }]),
    MessageModel.aggregate<Count>([{ $match: { ...mine('sentBy'), direction: 'outbound' } }, { $group: { _id: '$sentBy', n: { $sum: 1 } } }]),
    CampaignModel.aggregate<Count>([{ $match: { ...mine('launchedBy'), launchedAt: { $ne: null } } }, { $group: { _id: '$launchedBy', n: { $sum: 1 } } }]),
    // Signing up, in or out, and the server's own .env setup, are not yet doing something.
    AuditLogModel.aggregate<Count>([{ $match: { ...mine('actorId'), action: { $not: /^(auth\.|user\.admin_)/ } } }, { $group: { _id: '$actorId', n: { $sum: 1 } } }]),
    UserActivityModel.aggregate<{ _id: { u: unknown; kind: string }; n: number }>([{ $match: { ...mine('userId'), failed: { $ne: true } } }, { $group: { _id: { u: '$userId', kind: '$kind' }, n: { $sum: 1 } } }]),
  ]);
  const names = new Map(orgs.map((o) => [String(o._id), o.name]));
  const c = { connected: toMap(connected), contacts: toMap(contacts), messages: toMap(messages), campaigns: toMap(campaigns), audits: toMap(audits) };
  const act = new Map(acts.map((a) => [`${a._id.u}:${a._id.kind}`, a.n]));
  const items = users.map((u) => {
    const id = String(u._id);
    return {
      id, fullName: u.fullName, email: u.email, phone: u.phone, role: u.role, status: u.status, emailVerified: u.emailVerified,
      decidedAt: u.decidedAt ?? null, decidedBy: u.decidedByEmail ?? null, rejectReason: u.rejectReason || null,
      organization: names.get(String(u.organizationId)) ?? 'Deleted organization',
      method: u.signupMethod ?? null, googleLinked: !!u.googleId,
      createdAt: u.createdAt, lastLoginAt: u.lastLoginAt ?? null, lastSeenAt: u.lastSeenAt ?? null,
      online: !!u.lastSeenAt && u.lastSeenAt.getTime() >= Date.now() - ONLINE_WINDOW_MS,
      did: {
        connections: c.connected.get(String(u.organizationId)) ?? 0,
        contacts: c.contacts.get(id) ?? 0,
        messages: c.messages.get(id) ?? 0,
        campaigns: c.campaigns.get(id) ?? 0,
        actions: (c.audits.get(id) ?? 0) + (act.get(`${id}:action`) ?? 0),
        pages: act.get(`${id}:page`) ?? 0,
      },
    };
  });
  return { items, meta: { ...pageMeta(q, total), last24h: today, last7d: week, pending } };
};

/** One signup's timeline. Other organizations' customers and message texts stay private to them. */
export const signupActivity = async (id: string, q: { limit: number; before?: Date; kind?: ActivityKind }) => {
  const u = await UserModel.findById(new Types.ObjectId(id)).select('organizationId').lean();
  if (!u) throw NotFound('User');
  return userActivity(String(u.organizationId), id, { ...q, hideContents: true });
};

import { Types, type PipelineStage } from 'mongoose';
import { UserModel, publicUser } from '../users/user.model';
import { updateUser } from '../users/users.service';
import { OrganizationModel } from '../organizations/organization.model';
import { RefreshTokenModel } from '../auth/refresh-token.model';
import { forgotPassword, setPassword } from '../auth/auth.service';
import { CustomerModel } from '../customers/customer.model';
import { CampaignModel } from '../campaigns/campaign.model';
import { CustomerImportModel } from '../customer-import/import.model';
import { LeadSearchModel } from '../lead-finder/lead.model';
import { UsageDailyModel, type SendKind } from './usage.model';
import { UserActiveDayModel } from './presence.model';
import { signOutUser, userActivity, type ActivityKind } from './admin.service';
import { addDays, checkRange, dayIn, dayStart, ensureFresh, listMessageRecords, orgTimezone } from './usage.service';
import { ONLINE_WINDOW_MS } from './presence.service';
import { assignableRoles, type Role } from '../permissions/permissions';
import { BadRequest, Conflict, Forbidden, NotFound } from '../../common/errors';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';
import { sendSystemEmail } from '../../common/mailer/system-mailer';
import type { AuthContext } from '../../types/express';

/*
 * Accounts: every person, what they did per day/week/month/year, and their login.
 * Organization admins reach their own team. The platform owner reaches every organization, but the customers and
 * message texts of other organizations stay private to them: there the owner sees numbers, times and lead searches.
 */

// ---------- who may open which account ----------
const LOGIN_FIELDS = '+passwordHash';

const openAccount = async (actor: AuthContext, id: string) => {
  const user = await UserModel.findById(id).select(LOGIN_FIELDS);
  const own = !!user && String(user.organizationId) === actor.orgId;
  if (!user || (!own && !actor.platformOwner)) throw NotFound('User');
  return { user, own, orgId: String(user.organizationId) };
};

/** Why this account's login cannot be changed by the actor; undefined when it can. */
const lockedBecause = (actor: AuthContext, u: { _id: unknown; role: string; platformOwner?: boolean | null }) => {
  if (String(u._id) === actor.userId) return 'This is your own account. Change it in your own settings.';
  if (u.platformOwner) return 'This is the main admin account. Its login is set with ADMIN_EMAIL and ADMIN_PASSWORD in the server settings.';
  if (!assignableRoles(actor.role).includes(u.role as Role)) return 'You cannot manage a user with this role.';
  return undefined;
};

const openManageable = async (actor: AuthContext, id: string) => {
  const a = await openAccount(actor, id);
  const locked = lockedBecause(actor, a.user);
  if (locked) throw Forbidden(locked);
  return a;
};

// ---------- what people did ----------
export const WORK_KEYS = ['emails', 'emailsNotSent', 'emailsWaiting', 'whatsapp', 'whatsappNotSent', 'whatsappWaiting', 'leadSearches', 'leadsFound', 'contactsAdded', 'bulkSends', 'fileImports', 'minutes'] as const;
export type Work = Record<(typeof WORK_KEYS)[number], number>;
const noWork = (): Work => Object.fromEntries(WORK_KEYS.map((k) => [k, 0])) as Work;
const addWork = (a: Work, b: Partial<Work>) => { for (const k of WORK_KEYS) a[k] += b[k] ?? 0; return a; };

/** Work of these people between two local days (inclusive), as `userId|YYYY-MM-DD` → numbers. */
const workByDay = async (orgIds: Types.ObjectId[], userIds: Types.ObjectId[], from: string, to: string, tz: string, perDay = true) => {
  const out = new Map<string, Work>();
  if (!userIds.length) return out;
  const put = (r: { _id: { u: unknown; d?: string } } & Partial<Work>) => {
    const key = `${r._id.u}|${r._id.d ?? ''}`;
    out.set(key, addWork(out.get(key) ?? noWork(), r));
  };
  const orgs = { organizationId: { $in: orgIds } };
  const at = { $gte: dayStart(from, tz), $lt: dayStart(addDays(to, 1), tz) };
  const dates = { date: { $gte: from, $lte: to } };
  const day = (field: string) => (perDay ? { $dateToString: { format: '%Y-%m-%d', date: `$${field}`, timezone: tz } } : '');
  const stored = perDay ? '$date' : '';
  const when = (channel: string, ...keys: string[]) => ({ $sum: { $cond: [{ $eq: ['$channel', channel] }, { $add: keys.map((k) => ({ $ifNull: [`$counts.${k}`, 0] })) }, 0] } });
  const launcher = { $ifNull: ['$launchedBy', '$createdBy'] };
  type Row = { _id: { u: unknown; d?: string } } & Partial<Work>;
  const count = (field: string, date: string): PipelineStage => ({ $group: { _id: { u: `$${field}`, d: day(date) }, n: { $sum: 1 } } });
  const rows = await Promise.all([
    UsageDailyModel.aggregate<Row>([{ $match: { ...orgs, userId: { $in: userIds }, ...dates } }, { $group: {
      _id: { u: '$userId', d: stored },
      emails: when('email', 'sent', 'delivered', 'read'), emailsNotSent: when('email', 'failed', 'blocked', 'cancelled'), emailsWaiting: when('email', 'queued', 'pending_approval'),
      whatsapp: when('whatsapp', 'sent', 'delivered', 'read'), whatsappNotSent: when('whatsapp', 'failed', 'blocked', 'cancelled'), whatsappWaiting: when('whatsapp', 'queued', 'pending_approval'),
    } }]),
    LeadSearchModel.aggregate<Row>([{ $match: { ...orgs, createdBy: { $in: userIds }, createdAt: at } }, { $group: { _id: { u: '$createdBy', d: day('createdAt') }, leadSearches: { $sum: 1 }, leadsFound: { $sum: '$progress.found' } } }]),
    CustomerModel.aggregate([{ $match: { ...orgs, createdBy: { $in: userIds }, createdAt: at } }, count('createdBy', 'createdAt'), { $project: { contactsAdded: '$n' } }]) as Promise<Row[]>,
    CampaignModel.aggregate<Row>([{ $match: { ...orgs, launchedAt: at, $or: [{ launchedBy: { $in: userIds } }, { launchedBy: null, createdBy: { $in: userIds } }] } }, { $group: { _id: { u: launcher, d: day('launchedAt') }, bulkSends: { $sum: 1 } } }]),
    CustomerImportModel.aggregate([{ $match: { ...orgs, createdBy: { $in: userIds }, createdAt: at } }, count('createdBy', 'createdAt'), { $project: { fileImports: '$n' } }]) as Promise<Row[]>,
    UserActiveDayModel.aggregate<Row>([{ $match: { ...orgs, userId: { $in: userIds }, ...dates } }, { $group: { _id: { u: '$userId', d: stored }, minutes: { $sum: '$minutes' } } }]),
  ]);
  rows.flat().forEach(put);
  return out;
};

export const PERIODS = ['day', 'week', 'month', 'year'] as const;
export type Period = (typeof PERIODS)[number];
/** First day of the week (Monday), month or year a day belongs to. */
const periodStart = (day: string, period: Period) => {
  if (period === 'year') return `${day.slice(0, 4)}-01-01`;
  if (period === 'month') return `${day.slice(0, 7)}-01`;
  if (period === 'week') return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
  return day;
};

// ---------- the list ----------
export const ACCOUNT_SORTS = ['newest', 'name', 'last_seen', 'emails', 'whatsapp', 'leads'] as const;
type ListQuery = { page: number; limit: number; search?: string; role?: string; status?: string; from: string; to: string; sort: (typeof ACCOUNT_SORTS)[number] };
const MAX_ACCOUNTS = 5000;
const REFRESH_ORGS = 25;

/** Everyone the actor may see, with what each did in the chosen days, and the sum of all of them. */
export const listAccounts = async (actor: AuthContext, q: ListQuery) => {
  checkRange(q.from, q.to);
  const filter: Record<string, unknown> = actor.platformOwner ? {} : { organizationId: actor.orgId };
  if (q.role) filter.role = q.role;
  if (q.status) filter.status = q.status;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    const orgs = actor.platformOwner ? await OrganizationModel.find({ name: rx }).select('_id').limit(200).lean() : [];
    filter.$or = [{ fullName: rx }, { email: rx }, { phone: rx }, ...(orgs.length ? [{ organizationId: { $in: orgs.map((o) => o._id) } }] : [])];
  }
  const everyone = await UserModel.find(filter).sort({ lastSeenAt: -1, _id: -1 }).limit(MAX_ACCOUNTS).select('organizationId fullName createdAt lastSeenAt').lean();
  const orgIds = [...new Set(everyone.map((u) => String(u.organizationId)))];
  // Sending numbers are stored per day and refreshed hourly; the organizations used most recently are brought up to date now.
  for (let i = 0; i < Math.min(orgIds.length, REFRESH_ORGS); i += 5) await Promise.all(orgIds.slice(i, Math.min(i + 5, REFRESH_ORGS)).map((id) => ensureFresh(id, q.from, q.to)));

  const work = await workByDay(orgIds.map((id) => new Types.ObjectId(id)), everyone.map((u) => u._id), q.from, q.to, await orgTimezone(actor.orgId), false);
  const of = (id: unknown) => work.get(`${id}|`) ?? noWork();
  const time = (d?: Date | null) => d?.getTime() ?? 0;
  const byNumber = { emails: 'emails', whatsapp: 'whatsapp', leads: 'leadsFound' } as const;
  const { sort } = q;
  everyone.sort((a, b) => (sort === 'name' ? a.fullName.localeCompare(b.fullName)
    : sort === 'last_seen' ? time(b.lastSeenAt) - time(a.lastSeenAt)
      : sort === 'newest' ? time(b.createdAt as Date) - time(a.createdAt as Date)
        : of(b._id)[byNumber[sort]] - of(a._id)[byNumber[sort]] || a.fullName.localeCompare(b.fullName)));

  const ids = everyone.slice(toSkip(q), toSkip(q) + q.limit).map((u) => u._id);
  const users = await UserModel.find({ _id: { $in: ids } }).select(LOGIN_FIELDS).lean();
  const names = new Map((await OrganizationModel.find({ _id: { $in: users.map((u) => u.organizationId) } }).select('name').lean()).map((o) => [String(o._id), o.name]));
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return {
    items: ids.flatMap((id) => {
      const u = byId.get(String(id));
      return u ? [{ ...loginInfo(u), organization: names.get(String(u.organizationId)) ?? 'Deleted organization', work: of(id) }] : [];
    }),
    meta: { ...pageMeta(q, everyone.length), totals: everyone.reduce((a, u) => addWork(a, of(u._id)), noWork()) },
  };
};

/** The account and how the person signs in. Passwords are stored one-way (bcrypt), so only whether one is set can be shown. */
const loginInfo = (u: Record<string, any>) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
  ...publicUser(u),
  hasPassword: !!u.passwordHash,
  passwordChangedAt: u.passwordChangedAt ?? null,
  googleLinked: !!u.googleId,
  online: !!u.lastSeenAt && u.lastSeenAt.getTime() >= Date.now() - ONLINE_WINDOW_MS,
});

// ---------- one person ----------
/** Profile, login and totals for today, this week, this month, this year and since the account was made. */
export const accountDetail = async (actor: AuthContext, id: string) => {
  const { user, own, orgId } = await openAccount(actor, id);
  const tz = await orgTimezone(orgId);
  const today = dayIn(new Date(), tz);
  const first = dayIn(user.createdAt as Date, tz);
  await ensureFresh(orgId, first, today);
  const days = await workByDay([user.organizationId], [user._id], first, today, tz);
  const starts = { today, week: periodStart(today, 'week'), month: periodStart(today, 'month'), year: periodStart(today, 'year'), all: first };
  const totals = Object.fromEntries(Object.entries(starts).map(([k, start]) => {
    const t = noWork();
    for (const [key, w] of days) if (key.slice(-10) >= start) addWork(t, w);
    return [k, t];
  })) as Record<keyof typeof starts, Work>;
  const [org, sessions] = await Promise.all([
    OrganizationModel.findById(orgId).select('name').lean(),
    RefreshTokenModel.countDocuments({ userId: id, revokedAt: null, expiresAt: { $gt: new Date() } }),
  ]);
  return {
    ...loginInfo(user.toObject()), organization: org?.name ?? 'Deleted organization', sessions, timezone: tz, firstDay: first, today,
    /** False: another organization, so customers and message texts are left out. */
    ownOrganization: own, locked: lockedBecause(actor, user) ?? null, totals,
  };
};

/** One row per day, week, month or year of the range, newest first, including the ones with nothing. */
export const accountWork = async (actor: AuthContext, id: string, q: { from: string; to: string; period: Period }) => {
  checkRange(q.from, q.to);
  const { user, orgId } = await openAccount(actor, id);
  const { tz } = await ensureFresh(orgId, q.from, q.to);
  const days = await workByDay([user.organizationId], [user._id], q.from, q.to, tz);
  const rows = new Map<string, Work>();
  for (let d = q.from; d <= q.to; d = addDays(d, 1)) {
    const start = periodStart(d, q.period);
    const row = rows.get(start) ?? noWork();
    const w = days.get(`${id}|${d}`);
    rows.set(start, w ? addWork(row, w) : row);
  }
  return { ...q, timezone: tz, rows: [...rows].map(([start, w]) => ({ start, ...w })).reverse(), totals: [...rows.values()].reduce((a, w) => addWork(a, w), noWork()) };
};

/** Every message this person sent: to whom, about what and when. */
export const accountMessages = async (actor: AuthContext, id: string, q: { page: number; limit: number; from?: string; to?: string; channel?: string; status?: string; kind?: SendKind }) => {
  const { own, orgId } = await openAccount(actor, id);
  const r = await listMessageRecords(orgId, { ...q, userId: id });
  if (own) return r;
  return {
    ...r,
    items: r.items.map((m) => ({ _id: m._id, channel: m.channel, status: m.status, source: m.source, kind: m.kind, type: m.type, createdAt: m.createdAt, sentAt: m.sentAt, deliveredAt: m.deliveredAt, readAt: m.readAt, failedAt: m.failedAt, sentByName: m.sentByName, private: true })),
  };
};

/** This person's Lead Finder searches: what they looked for, where, when and how much was found. */
export const accountSearches = async (actor: AuthContext, id: string, q: { page: number; limit: number }) => {
  const { orgId } = await openAccount(actor, id);
  const filter = { organizationId: orgId, createdBy: id };
  const [items, total] = await Promise.all([
    LeadSearchModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).select('keyword location radiusKm source status progress center.label error createdAt completedAt').lean(),
    LeadSearchModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

export const accountActivity = async (actor: AuthContext, id: string, q: { limit: number; before?: Date; kind?: ActivityKind }) => {
  const { own, orgId } = await openAccount(actor, id);
  return userActivity(orgId, id, { ...q, hideContents: !own });
};

// ---------- login and controls ----------
type AccountPatch = { fullName?: string; email?: string; phone?: string; jobTitle?: string; role?: Role; status?: 'active' | 'disabled' };

/** Tells the person, so a change to their login never happens silently. */
const tell = (to: string, subject: string, text: string) => { void sendSystemEmail(to, subject, `<p>${text}</p>`, text); };

export const updateAccount = async (actor: AuthContext, id: string, patch: AccountPatch) => {
  const { user, orgId } = await openManageable(actor, id);
  const { role, status, ...profile } = patch;
  const oldEmail = user.email;
  const newEmail = profile.email && profile.email !== oldEmail ? profile.email : undefined;
  if (newEmail && (await UserModel.exists({ email: newEmail }))) throw Conflict('Another account already uses this email');
  // Role and status first: these have their own checks (e.g. the last admin of an organization must stay).
  if (role || status) await updateUser({ ...actor, orgId }, id, { ...(role ? { role } : {}), ...(status ? { status } : {}) });
  const set: Record<string, unknown> = Object.fromEntries(Object.entries(profile).filter(([, v]) => v !== undefined));
  if (Object.keys(set).length) {
    // Nobody has proven they own the new address yet, and reset links sent to the old one must stop working.
    const reset = newEmail ? { $unset: { passwordResetTokenHash: 1, passwordResetExpires: 1, emailVerifyTokenHash: 1 } } : {};
    try {
      await UserModel.updateOne({ _id: id }, { $set: { ...set, ...(newEmail ? { emailVerified: false } : {}) }, ...reset }, { runValidators: true });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw Conflict('Another account already uses this email');
      throw err;
    }
  }
  if (newEmail) for (const to of [oldEmail, newEmail]) tell(to, 'Your login email was changed', `An administrator changed the login email of your account from ${oldEmail} to ${newEmail}. If you did not expect this, contact your administrator.`);
  return { orgId, account: await accountDetail(actor, id), changed: Object.keys(patch) };
};

/** Gives the person a new password and signs them out everywhere. */
export const setAccountPassword = async (actor: AuthContext, id: string, password: string) => {
  const { user, orgId } = await openManageable(actor, id);
  await setPassword(user, password, new Date()); // exact time: also ends a session opened this very second
  tell(user.email, 'Your password was changed', 'An administrator set a new password for your account and signed it out on every device. Ask your administrator for the new password, or use "Forgot password?" to choose your own.');
  return { orgId };
};

/** Emails the person a link to choose a new password themselves. */
export const sendAccountResetLink = async (actor: AuthContext, id: string) => {
  const { user, orgId } = await openManageable(actor, id);
  if (user.status !== 'active') throw BadRequest('Enable the account first');
  const sent = await forgotPassword(user.email, { ip: 'admin', userAgent: 'admin' });
  return { orgId, delivered: !!sent?.delivered, email: user.email };
};

export const signOutAccount = async (actor: AuthContext, id: string) => {
  const { orgId } = await openManageable(actor, id);
  return { orgId, ...(await signOutUser({ ...actor, orgId }, id)) };
};

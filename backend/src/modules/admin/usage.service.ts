import { csvCell } from '../customers/customers.export';
import { Types } from 'mongoose';
import { UsageDailyModel, UsageStateModel, COUNT_KEYS, type SendKind } from './usage.model';
import { MessageModel } from '../conversations/message.model';
import { CampaignModel } from '../campaigns/campaign.model';
import { OrganizationModel } from '../organizations/organization.model';
import { UserModel } from '../users/user.model';
import { enqueue, QUEUES } from '../../queue/queues';
import { BadRequest } from '../../common/errors';
import { pageMeta, toSkip } from '../../common/utils/pagination';
import { logger } from '../../common/logger';

type Counts = Record<(typeof COUNT_KEYS)[number], number>;
const zero = (): Counts => Object.fromEntries(COUNT_KEYS.map((k) => [k, 0])) as Counts;
const DAY = 86400_000;

// ---------- dates in the organization's time zone ----------
const validTz = (tz?: string | null) => { try { if (tz) { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } } catch { /* fall through */ } return 'UTC'; };
export const orgTimezone = async (orgId: string) => validTz((await OrganizationModel.findById(orgId).select('settings.timezone').lean())?.settings?.timezone);
/** YYYY-MM-DD of an instant in a time zone. */
export const dayIn = (d: Date, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** The UTC instant at which a local day starts in a time zone. */
export const dayStart = (day: string, tz: string) => {
  const guess = Date.parse(`${day}T00:00:00Z`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const asLocal = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return new Date(guess - (asLocal - guess));
};
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

const KIND_OF: Record<string, SendKind> = { campaign: 'bulk', agent: 'direct', api: 'direct', workflow: 'automation', ai: 'ai', system: 'system' };

/** Campaign id → the person it counts for (who launched it; older campaigns: who created it). */
const campaignOwners = async (ids: unknown[]) => {
  const list = ids.length ? await CampaignModel.find({ _id: { $in: ids } }).select('launchedBy createdBy').lean() : [];
  return new Map(list.map((c) => [String(c._id), c.launchedBy ?? c.createdBy ?? null]));
};

/**
 * Rebuilds the daily usage records of [from, to] (local days, inclusive) from the messages themselves.
 * Idempotent: records keep their ids, counts are replaced, records for combinations that no longer exist are removed.
 */
export const rollupUsage = (orgId: string, from: string, to: string) => {
  // One at a time per organization: two at once could each remove the records the other just wrote.
  const run = (rollups.get(orgId) ?? Promise.resolve()).then(() => rollup(orgId, from, to));
  const settled = run.then(() => undefined, () => undefined);
  rollups.set(orgId, settled);
  void settled.then(() => { if (rollups.get(orgId) === settled) rollups.delete(orgId); });
  return run;
};
const rollups = new Map<string, Promise<void>>();

const rollup = async (orgId: string, from: string, to: string) => {
  const tz = await orgTimezone(orgId);
  const org = new Types.ObjectId(orgId);
  const rows: { _id: { d: string; ch: string; u?: Types.ObjectId; c?: Types.ObjectId; s: string; st: string }; n: number }[] = await MessageModel.aggregate([
    { $match: { organizationId: org, direction: 'outbound', createdAt: { $gte: dayStart(from, tz), $lt: dayStart(addDays(to, 1), tz) } } },
    { $group: { _id: { d: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: tz } }, ch: '$channel', u: '$sentBy', c: '$campaignId', s: '$source', st: '$status' }, n: { $sum: 1 } } },
  ]).allowDiskUse(true);

  const owners = await campaignOwners([...new Set(rows.filter((r) => r._id.c && !r._id.u).map((r) => String(r._id.c)))]);
  const acc = new Map<string, { date: string; userId: Types.ObjectId | null; channel: 'whatsapp' | 'email'; kind: SendKind; counts: Counts; campaigns: Set<string> }>();
  for (const r of rows) {
    const userId = (r._id.u ?? (r._id.c ? owners.get(String(r._id.c)) : null) ?? null) as Types.ObjectId | null;
    const kind = KIND_OF[r._id.s] ?? 'direct';
    const key = `${r._id.d}|${userId ?? ''}|${r._id.ch}|${kind}`;
    let a = acc.get(key);
    if (!a) acc.set(key, (a = { date: r._id.d, userId, channel: r._id.ch as 'whatsapp' | 'email', kind, counts: zero(), campaigns: new Set() }));
    a.counts.total += r.n;
    if (r._id.st in a.counts) a.counts[r._id.st as keyof Counts] += r.n;
    if (r._id.c) a.campaigns.add(String(r._id.c));
  }

  const stamp = new Date();
  if (acc.size) {
    await UsageDailyModel.bulkWrite([...acc.values()].map((a) => ({
      updateOne: {
        filter: { organizationId: org, date: a.date, userId: a.userId, channel: a.channel, kind: a.kind },
        update: { $set: { counts: a.counts, campaignIds: [...a.campaigns].slice(0, 500).map((c) => new Types.ObjectId(c)), rolledUpAt: stamp } },
        upsert: true,
      },
    })), { ordered: false });
  }
  await UsageDailyModel.deleteMany({ organizationId: org, date: { $gte: from, $lte: to }, rolledUpAt: { $lt: stamp } });
  await UsageStateModel.updateOne({ organizationId: org }, { $set: { lastRollupAt: stamp } }, { upsert: true });
  return { records: acc.size };
};

/** Whole history, in 31-day windows from the first outbound message. */
export const backfillUsage = async (orgId: string) => {
  const tz = await orgTimezone(orgId);
  const first = await MessageModel.findOne({ organizationId: orgId, direction: 'outbound' }).sort({ createdAt: 1 }).select('createdAt').lean();
  const today = dayIn(new Date(), tz);
  let records = 0;
  if (first) {
    for (let from = dayIn(first.createdAt as Date, tz); from <= today; from = addDays(from, 31)) {
      const to = addDays(from, 30) < today ? addDays(from, 30) : today;
      records += (await rollupUsage(orgId, from, to)).records;
    }
  }
  await UsageStateModel.updateOne({ organizationId: orgId }, { $set: { backfilledAt: new Date(), backfillFrom: first ? dayIn(first.createdAt as Date, tz) : today } }, { upsert: true });
  return { records };
};

/** Hourly: refresh the last 3 days of every organization that sent something recently (delivery receipts arrive late). */
export const rollupRecentUsage = async () => {
  const orgIds = await MessageModel.distinct('organizationId', { direction: 'outbound', updatedAt: { $gte: new Date(Date.now() - 3 * DAY) } });
  for (const id of orgIds) {
    const orgId = String(id);
    try {
      const today = dayIn(new Date(), await orgTimezone(orgId));
      await rollupUsage(orgId, addDays(today, -2), today);
    } catch (err) { logger.error({ err, orgId }, 'Usage rollup failed'); }
  }
  return { orgs: orgIds.length };
};

/** Before reading: today and yesterday are always fresh; a never-backfilled organization gets its history built in the background. */
export const ensureFresh = async (orgId: string, from: string, to: string) => {
  const tz = await orgTimezone(orgId);
  const today = dayIn(new Date(), tz);
  const state = await UsageStateModel.findOne({ organizationId: orgId }).lean();
  if (!state?.backfilledAt) {
    await enqueue(QUEUES.analytics, 'usage-backfill', { organizationId: orgId }, { idempotencyKey: `usage-backfill-${orgId}-${today}` });
    // Answer this request completely anyway (bounded so a request never scans years of messages).
    const start = daysBetween(from, to) > 366 ? addDays(to, -366) : from;
    await rollupUsage(orgId, start, to < today ? to : today);
  } else if (to >= addDays(today, -1)) {
    await rollupUsage(orgId, addDays(today, -1), today);
  }
  return { tz, today, state: await UsageStateModel.findOne({ organizationId: orgId }).lean() };
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const checkRange = (from: string, to: string) => {
  if (!DATE.test(from) || !DATE.test(to) || from > to) throw BadRequest('Choose a valid date range');
  if (daysBetween(from, to) > 3660) throw BadRequest('The range can be at most 10 years');
};

type Summary = { total: number; accepted: number; delivered: number; read: number; failed: number; blocked: number; queued: number };
const summarize = (c: Partial<Counts>): Summary => ({
  total: c.total ?? 0,
  accepted: (c.sent ?? 0) + (c.delivered ?? 0) + (c.read ?? 0), // accepted by WhatsApp / the email provider
  delivered: (c.delivered ?? 0) + (c.read ?? 0),
  read: c.read ?? 0,
  failed: c.failed ?? 0,
  blocked: (c.blocked ?? 0) + (c.cancelled ?? 0),
  queued: (c.queued ?? 0) + (c.pending_approval ?? 0),
});
const add = (a: Partial<Counts>, b: Partial<Counts>) => { for (const k of COUNT_KEYS) a[k] = (a[k] ?? 0) + (b[k] ?? 0); return a; };

/** Company-wide usage for a date range: totals, one row per day, one row per person. */
export const usageReport = async (orgId: string, q: { from: string; to: string; userId?: string; channel?: 'whatsapp' | 'email' }) => {
  checkRange(q.from, q.to);
  const { tz, state } = await ensureFresh(orgId, q.from, q.to);
  const filter: Record<string, unknown> = { organizationId: new Types.ObjectId(orgId), date: { $gte: q.from, $lte: q.to } };
  if (q.userId) filter.userId = q.userId === 'automation' ? null : new Types.ObjectId(q.userId);
  if (q.channel) filter.channel = q.channel;
  const docs = await UsageDailyModel.find(filter).lean();

  const days = new Map<string, Record<'whatsapp' | 'email', Partial<Counts>>>();
  const people = new Map<string, { whatsapp: Partial<Counts>; email: Partial<Counts>; bulk: Partial<Counts>; direct: Partial<Counts>; campaigns: Set<string>; activeDays: Set<string> }>();
  const totals = { whatsapp: {} as Partial<Counts>, email: {} as Partial<Counts> };
  const byKind: Record<string, Partial<Counts>> = {};
  for (const d of docs) {
    const ch = d.channel as 'whatsapp' | 'email';
    const c = d.counts as unknown as Counts;
    const day = days.get(d.date) ?? { whatsapp: {}, email: {} };
    add(day[ch], c); days.set(d.date, day);
    add(totals[ch], c);
    add((byKind[d.kind] ??= {}), c);
    const key = d.userId ? String(d.userId) : 'automation';
    const p = people.get(key) ?? { whatsapp: {}, email: {}, bulk: {}, direct: {}, campaigns: new Set(), activeDays: new Set() };
    add(p[ch], c);
    if (d.kind === 'bulk') add(p.bulk, c);
    if (d.kind === 'direct') add(p.direct, c);
    d.campaignIds?.forEach((id) => p.campaigns.add(String(id)));
    p.activeDays.add(d.date);
    people.set(key, p);
  }
  const users = await UserModel.find({ _id: { $in: [...people.keys()].filter((k) => k !== 'automation') } }).select('fullName email role status').lean();
  const userMap = new Map(users.map((u) => [String(u._id), u]));

  // Every day of the range gets a row, including days with nothing sent.
  const daily: { date: string; whatsapp: Summary; email: Summary }[] = [];
  const span = Math.min(daysBetween(q.from, q.to), 3660);
  for (let i = span; i >= 0; i--) {
    const date = addDays(q.from, i);
    const d = days.get(date);
    daily.push({ date, whatsapp: summarize(d?.whatsapp ?? {}), email: summarize(d?.email ?? {}) });
  }
  return {
    from: q.from, to: q.to, timezone: tz,
    history: { backfilledAt: state?.backfilledAt ?? null, since: state?.backfillFrom ?? null, lastRollupAt: state?.lastRollupAt ?? null },
    totals: { whatsapp: summarize(totals.whatsapp), email: summarize(totals.email) },
    byKind: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, summarize(v)])),
    daily,
    users: [...people.entries()].map(([key, p]) => {
      const u = userMap.get(key);
      return {
        userId: key, name: key === 'automation' ? 'Automations & AI' : u?.fullName ?? 'Deleted user', userEmail: u?.email, role: u?.role, status: u?.status,
        whatsapp: summarize(p.whatsapp), email: summarize(p.email), bulk: summarize(p.bulk), direct: summarize(p.direct), campaigns: p.campaigns.size, activeDays: p.activeDays.size,
      };
    }).sort((a, b) => (b.whatsapp.total + b.email.total) - (a.whatsapp.total + a.email.total)),
  };
};

/** One person's day-by-day usage, split by channel and by bulk/direct. */
export const userUsage = async (orgId: string, userId: string, q: { from: string; to: string }) => {
  const report = await usageReport(orgId, { ...q, userId });
  const docs = await UsageDailyModel.find({ organizationId: orgId, userId: userId === 'automation' ? null : userId, date: { $gte: q.from, $lte: q.to } }).sort({ date: -1 }).lean();
  return {
    ...report,
    records: docs.map((d) => ({ id: String(d._id), date: d.date, channel: d.channel, kind: d.kind, ...summarize(d.counts as unknown as Counts), campaigns: d.campaignIds?.length ?? 0, updatedAt: d.rolledUpAt })),
  };
};

// ---------- bulk sends and individual message records ----------
const campaignIdsOf = async (orgId: string, userId: string) =>
  (await CampaignModel.find({ organizationId: orgId, $or: [{ launchedBy: userId }, { launchedBy: null, createdBy: userId }] }).select('_id').lean()).map((c) => c._id);

/** Every bulk send (campaign) that was launched, with who launched it and its delivery numbers. */
export const listBulkSends = async (orgId: string, q: { page: number; limit: number; from?: string; to?: string; userId?: string; channel?: string; status?: string }) => {
  const tz = await orgTimezone(orgId);
  const filter: Record<string, unknown> = { organizationId: orgId, launchedAt: { $ne: null } };
  if (q.from || q.to) filter.launchedAt = { ...(q.from ? { $gte: dayStart(q.from, tz) } : {}), ...(q.to ? { $lt: dayStart(addDays(q.to, 1), tz) } : {}) };
  if (q.userId) filter.$or = [{ launchedBy: q.userId }, { launchedBy: null, createdBy: q.userId }];
  if (q.channel) filter.channel = q.channel;
  if (q.status) filter.status = q.status;
  const [items, total] = await Promise.all([
    CampaignModel.find(filter).sort({ launchedAt: -1 }).skip(toSkip(q)).limit(q.limit)
      .select('name channel status purpose audienceSize stats launchedAt completedAt launchedBy createdBy approvedBy lastError autoPaused')
      .populate('launchedBy createdBy approvedBy', 'fullName email').lean(),
    CampaignModel.countDocuments(filter),
  ]);
  return { items: items.map((c) => ({ ...c, sentBy: c.launchedBy ?? c.createdBy })), meta: pageMeta(q, total) };
};

type MessageQuery = { page: number; limit: number; from?: string; to?: string; userId?: string; campaignId?: string; channel?: string; status?: string; kind?: SendKind };
const messageFilter = async (orgId: string, q: Omit<MessageQuery, 'page' | 'limit'>) => {
  const tz = await orgTimezone(orgId);
  const filter: Record<string, unknown> = { organizationId: new Types.ObjectId(orgId), direction: 'outbound' };
  if (q.from || q.to) filter.createdAt = { ...(q.from ? { $gte: dayStart(q.from, tz) } : {}), ...(q.to ? { $lt: dayStart(addDays(q.to, 1), tz) } : {}) };
  if (q.channel) filter.channel = q.channel;
  if (q.status) filter.status = q.status === 'delivered' ? { $in: ['delivered', 'read'] } : q.status;
  if (q.campaignId) filter.campaignId = new Types.ObjectId(q.campaignId);
  if (q.kind) filter.source = { $in: Object.entries(KIND_OF).filter(([, k]) => k === q.kind).map(([s]) => s) };
  if (q.userId === 'automation') { filter.sentBy = null; filter.source = { $in: ['workflow', 'ai', 'system'] }; }
  else if (q.userId) filter.$or = [{ sentBy: new Types.ObjectId(q.userId) }, { campaignId: { $in: await campaignIdsOf(orgId, q.userId) } }];
  return filter;
};

const PREVIEW_FIELDS = 'channel status source type subject body template.name error campaignId sentBy customerId createdAt sentAt deliveredAt readAt failedAt';
const CAMPAIGN_POPULATE = { path: 'campaignId', select: 'name launchedBy createdBy', populate: { path: 'launchedBy createdBy', select: 'fullName' } };
type PopulatedCampaign = { _id: unknown; name?: string; launchedBy?: { fullName?: string } | null; createdBy?: { fullName?: string } | null } | null;
/** Who a message counts for: the person who sent it, or who launched its campaign; automations otherwise. */
const senderName = (m: { sentBy?: unknown; campaignId?: unknown; source: string }) => {
  const by = (m.sentBy as { fullName?: string } | null)?.fullName;
  const camp = m.campaignId as PopulatedCampaign;
  return by ?? camp?.launchedBy?.fullName ?? camp?.createdBy?.fullName ?? ({ workflow: 'Automation', ai: 'AI assistant', system: 'System' } as Record<string, string>)[m.source] ?? '—';
};

/** Each and every outbound message, newest first. */
export const listMessageRecords = async (orgId: string, q: MessageQuery) => {
  const filter = await messageFilter(orgId, q);
  const [items, total] = await Promise.all([
    MessageModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).select(PREVIEW_FIELDS)
      .populate('customerId', 'fullName phone email').populate('sentBy', 'fullName').populate(CAMPAIGN_POPULATE).lean(),
    MessageModel.countDocuments(filter),
  ]);
  return {
    items: items.map((m) => ({ ...m, kind: KIND_OF[m.source] ?? m.source, sentByName: senderName(m), body: m.body?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) })),
    meta: pageMeta(q, total),
  };
};

const csv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\n');

export const usageCsv = async (orgId: string, q: { from: string; to: string; userId?: string }) => {
  checkRange(q.from, q.to);
  await ensureFresh(orgId, q.from, q.to);
  const filter: Record<string, unknown> = { organizationId: orgId, date: { $gte: q.from, $lte: q.to } };
  if (q.userId) filter.userId = q.userId === 'automation' ? null : q.userId;
  const docs = await UsageDailyModel.find(filter).sort({ date: 1 }).populate('userId', 'fullName email').lean();
  return csv([
    ['Record ID', 'Date', 'Person', 'Email', 'Channel', 'Kind', 'Total', 'Accepted', 'Delivered', 'Read/opened', 'Failed', 'Blocked', 'Waiting', 'Campaigns'],
    ...docs.map((d) => {
      const u = d.userId as unknown as { fullName?: string; email?: string } | null;
      const s = summarize(d.counts as unknown as Counts);
      return [String(d._id), d.date, u?.fullName ?? 'Automations & AI', u?.email, d.channel, d.kind, s.total, s.accepted, s.delivered, s.read, s.failed, s.blocked, s.queued, d.campaignIds?.length ?? 0];
    }),
  ]);
};

/** Up to 100 000 message records as CSV (streamed in pages to keep memory flat). */
export async function* messageRecordsCsv(orgId: string, q: Omit<MessageQuery, 'page' | 'limit'>) {
  const filter = await messageFilter(orgId, q);
  yield `\uFEFF${csv([['Message ID', 'Created', 'Channel', 'Kind', 'Status', 'Sent by', 'Campaign', 'Customer', 'Phone', 'Email', 'Subject / template', 'Preview', 'Sent at', 'Delivered at', 'Read at', 'Failed at', 'Error']])}\n`;
  let lastId: Types.ObjectId | undefined;
  for (let n = 0; n < 100_000;) {
    const page = await MessageModel.find(lastId ? { ...filter, _id: { $lt: lastId } } : filter).sort({ _id: -1 }).limit(2000).select(PREVIEW_FIELDS)
      .populate('customerId', 'fullName phone email').populate('sentBy', 'fullName').populate(CAMPAIGN_POPULATE).lean();
    if (!page.length) break;
    yield `${csv(page.map((m) => {
      const c = m.customerId as unknown as { fullName?: string; phone?: string; email?: string } | null;
      const camp = m.campaignId as unknown as PopulatedCampaign;
      return [String(m._id), m.createdAt, m.channel, KIND_OF[m.source] ?? m.source, m.status, senderName(m), camp?.name, c?.fullName, c?.phone, c?.email,
        m.subject ?? m.template?.name, m.body?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200), m.sentAt, m.deliveredAt, m.readAt, m.failedAt, m.error?.message];
    }))}\n`;
    n += page.length;
    lastId = page.at(-1)!._id as Types.ObjectId;
  }
}

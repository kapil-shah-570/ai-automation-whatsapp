import { Types } from 'mongoose';
import { logger } from '../../common/logger';
import { UserModel } from '../users/user.model';
import { OrganizationModel } from '../organizations/organization.model';
import { UserActiveDayModel } from './presence.model';
import { addDays, dayIn, orgTimezone } from './usage.service';

const MINUTE = 60_000;
/** Who counts as "online now": used the app in the last 5 minutes. */
export const ONLINE_WINDOW_MS = 5 * MINUTE;

const lastTouch = new Map<string, number>();
const tzCache = new Map<string, { tz: string; at: number }>();
const tzOf = async (orgId: string) => {
  const c = tzCache.get(orgId);
  if (c && Date.now() - c.at < 10 * MINUTE) return c.tz;
  const tz = await orgTimezone(orgId);
  tzCache.set(orgId, { tz, at: Date.now() });
  return tz;
};

/** Records that someone is using the app. At most one write per person per minute; never blocks or fails the request. */
export const touchPresence = (userId: string, orgId: string) => {
  const now = Date.now();
  if (now - (lastTouch.get(userId) ?? 0) < MINUTE) return;
  lastTouch.set(userId, now);
  if (lastTouch.size > 50_000) lastTouch.clear();
  void (async () => {
    const at = new Date(now);
    const date = dayIn(at, await tzOf(orgId));
    await Promise.all([
      UserModel.updateOne({ _id: userId }, { $set: { lastSeenAt: at } }),
      UserActiveDayModel.updateOne(
        { organizationId: orgId, userId, date },
        { $inc: { minutes: 1 }, $set: { lastSeenAt: at }, $setOnInsert: { firstSeenAt: at } },
        { upsert: true },
      ),
    ]);
  })().catch((err) => logger.debug({ err }, 'presence update skipped'));
};

/** How many people are working: online now, today, this week, and per day for a period. */
export const presenceReport = async (orgId: string, days = 30) => {
  const org = new Types.ObjectId(orgId);
  const tz = await orgTimezone(orgId);
  const today = dayIn(new Date(), tz);
  const from = addDays(today, -(days - 1));
  const [users, records] = await Promise.all([
    UserModel.find({ organizationId: org }).select('fullName email role status lastSeenAt lastLoginAt').lean(),
    UserActiveDayModel.find({ organizationId: org, date: { $gte: from } }).lean(),
  ]);
  const onlineSince = Date.now() - ONLINE_WINDOW_MS;
  const weekFrom = addDays(today, -6);
  const perDay = new Map<string, { users: Set<string>; minutes: number }>();
  const perUser = new Map<string, { days: Set<string>; minutes: number; today: number }>();
  for (const r of records) {
    const id = String(r.userId);
    const d = perDay.get(r.date) ?? { users: new Set(), minutes: 0 };
    d.users.add(id); d.minutes += r.minutes; perDay.set(r.date, d);
    const u = perUser.get(id) ?? { days: new Set(), minutes: 0, today: 0 };
    u.days.add(r.date); u.minutes += r.minutes; if (r.date === today) u.today += r.minutes; perUser.set(id, u);
  }
  const activeIn = (since: string) => new Set(records.filter((r) => r.date >= since).map((r) => String(r.userId))).size;
  const byRole: Record<string, number> = {};
  for (const u of users) if (u.status === 'active') byRole[u.role] = (byRole[u.role] ?? 0) + 1;
  const daily = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, -i);
    const d = perDay.get(date);
    daily.push({ date, activeUsers: d?.users.size ?? 0, minutes: d?.minutes ?? 0 });
  }
  return {
    timezone: tz,
    days,
    totals: {
      users: users.length,
      activeAccounts: users.filter((u) => u.status === 'active').length,
      disabled: users.filter((u) => u.status === 'disabled').length,
      onlineNow: users.filter((u) => u.lastSeenAt && u.lastSeenAt.getTime() >= onlineSince).length,
      activeToday: activeIn(today),
      activeThisWeek: activeIn(weekFrom),
      activeInPeriod: perUser.size,
      neverSignedIn: users.filter((u) => !u.lastLoginAt && !u.lastSeenAt).length,
    },
    byRole,
    daily,
    people: users.map((u) => {
      const p = perUser.get(String(u._id));
      return {
        id: String(u._id), fullName: u.fullName, email: u.email, role: u.role, status: u.status,
        lastSeenAt: u.lastSeenAt ?? null, online: !!u.lastSeenAt && u.lastSeenAt.getTime() >= onlineSince,
        activeDays: p?.days.size ?? 0, minutes: p?.minutes ?? 0, minutesToday: p?.today ?? 0,
      };
    }).sort((a, b) => Number(b.online) - Number(a.online) || (b.lastSeenAt?.getTime() ?? 0) - (a.lastSeenAt?.getTime() ?? 0)),
  };
};

/** Whole-platform numbers for super admins: every organization (days in UTC). */
export const platformReport = async () => {
  const today = dayIn(new Date(), 'UTC');
  const onlineSince = new Date(Date.now() - ONLINE_WINDOW_MS);
  const [orgs, users, activeUsers, onlineNow, activeToday, activeWeek, perOrg] = await Promise.all([
    OrganizationModel.countDocuments({}),
    UserModel.countDocuments({}),
    UserModel.countDocuments({ status: 'active' }),
    UserModel.countDocuments({ lastSeenAt: { $gte: onlineSince } }),
    UserModel.countDocuments({ lastSeenAt: { $gte: new Date(Date.now() - 86400_000) } }),
    UserActiveDayModel.distinct('userId', { date: { $gte: addDays(today, -7) } }),
    UserModel.aggregate([
      { $group: { _id: '$organizationId', users: { $sum: 1 }, online: { $sum: { $cond: [{ $gte: ['$lastSeenAt', onlineSince] }, 1, 0] } }, lastSeenAt: { $max: '$lastSeenAt' } } },
      { $sort: { online: -1, lastSeenAt: -1 } }, { $limit: 50 },
      { $lookup: { from: 'organizations', localField: '_id', foreignField: '_id', as: 'org', pipeline: [{ $project: { name: 1, createdAt: 1 } }] } },
    ]),
  ]);
  return {
    totals: { organizations: orgs, users, activeAccounts: activeUsers, onlineNow, activeLast24h: activeToday, activeLast7d: activeWeek.length },
    organizations: perOrg.map((o: { _id: unknown; users: number; online: number; lastSeenAt?: Date; org: { name: string; createdAt: Date }[] }) => ({
      id: String(o._id), name: o.org[0]?.name ?? 'Deleted organization', createdAt: o.org[0]?.createdAt, users: o.users, online: o.online, lastSeenAt: o.lastSeenAt ?? null,
    })),
  };
};

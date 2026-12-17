import { NotificationModel, type NotificationCategory } from './notification.model';
import { UserModel } from '../users/user.model';
import { enqueue, QUEUES } from '../../queue/queues';
import { ROLE_PERMISSIONS, type Permission, type Role } from '../permissions/permissions';
import { logger } from '../../common/logger';
import { env } from '../../config/env';
import { pageMeta, toSkip } from '../../common/utils/pagination';

export interface NotifyInput {
  organizationId: string;
  category: NotificationCategory;
  title: string;
  body?: string;
  link?: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
  /** Target explicit users, or everyone in the org holding a permission / role. */
  userIds?: string[];
  permission?: Permission;
  roles?: Role[];
  /** Prevents duplicate notifications for the same event per user. */
  dedupeKey?: string;
}

/** Creates in-app notifications and queues emails according to each user's preferences. Never throws. */
export const notify = async (n: NotifyInput) => {
  try {
    const filter: Record<string, unknown> = { organizationId: n.organizationId, status: 'active' };
    if (n.userIds?.length) filter._id = { $in: n.userIds };
    else {
      const roles = n.roles ?? (n.permission ? (Object.keys(ROLE_PERMISSIONS) as Role[]).filter((r) => ROLE_PERMISSIONS[r].includes(n.permission!)) : ['org_admin']);
      filter.role = { $in: roles };
    }
    const users = await UserModel.find(filter).select('email fullName notificationPreferences').lean();
    for (const u of users) {
      const prefs = u.notificationPreferences;
      const catOn = (prefs?.categories as Record<string, boolean> | undefined)?.[n.category] ?? true;
      if (!catOn) continue;
      if (prefs?.inApp ?? true) {
        try {
          await NotificationModel.create({
            organizationId: n.organizationId, userId: u._id, category: n.category, severity: n.severity ?? 'info',
            title: n.title, body: n.body, link: n.link, dedupeKey: n.dedupeKey,
          });
        } catch (err) {
          if ((err as { code?: number }).code === 11000) continue; // already notified
          throw err;
        }
      }
      if (prefs?.email ?? true) {
        await enqueue(QUEUES.notifications, 'email', {
          organizationId: n.organizationId, to: u.email, subject: n.title,
          html: `<p>${escapeHtml(n.body ?? n.title)}</p>${n.link ? `<p><a href="${env.APP_URL}${n.link}">Open in AutomateAI</a></p>` : ''}`,
          text: `${n.body ?? n.title}${n.link ? `\n${env.APP_URL}${n.link}` : ''}`,
        }, n.dedupeKey ? { idempotencyKey: `notif-${u._id}-${n.dedupeKey}` } : {});
      }
    }
  } catch (err) {
    logger.error({ err, title: n.title }, 'notify failed');
  }
};

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const listNotifications = async (userId: string, q: { page: number; limit: number; unread?: boolean; category?: string }) => {
  const filter: Record<string, unknown> = { userId };
  if (q.unread) filter.readAt = null;
  if (q.category) filter.category = q.category;
  const [items, total] = await Promise.all([
    NotificationModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).lean(),
    NotificationModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};
export const unreadCount = (userId: string) => NotificationModel.countDocuments({ userId, readAt: null });
export const markRead = (userId: string, id: string) => NotificationModel.updateOne({ _id: id, userId }, { readAt: new Date() });
export const markAllRead = (userId: string) => NotificationModel.updateMany({ userId, readAt: null }, { readAt: new Date() });

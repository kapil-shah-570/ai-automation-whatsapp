import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { NOTIFICATION_CATEGORIES } from './notification.model';
import * as svc from './notifications.service';

export const notificationsRouter = Router();
notificationsRouter.use(authenticate, authorize('notifications:read'));
const listQ = paginationSchema.extend({ unread: z.enum(['true', 'false']).optional().transform((v) => v === 'true'), category: z.enum(NOTIFICATION_CATEGORIES).optional() });

notificationsRouter.get('/', validate({ query: listQ }), h(async (req, res) => {
  const { items, meta } = await svc.listNotifications(req.auth!.userId, req.vquery);
  ok(res, items, meta);
}));
notificationsRouter.get('/unread-count', h(async (req, res) => ok(res, { count: await svc.unreadCount(req.auth!.userId) })));
notificationsRouter.post('/read-all', h(async (req, res) => { await svc.markAllRead(req.auth!.userId); ok(res, { ok: true }); }));
notificationsRouter.post('/:id/read', validate({ params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }) }), h(async (req, res) => {
  await svc.markRead(req.auth!.userId, req.params.id as string);
  ok(res, { ok: true });
}));

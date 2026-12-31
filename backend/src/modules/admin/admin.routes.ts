import { Router, type Request } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { audit, recordAudit } from '../audit-logs/audit-logs.service';
import * as svc from './admin.service';
import { accountsRouter } from './accounts.routes';
import * as signups from './signups.service';
import { acceptSignup, rejectSignup } from '../auth/signup-approval';
import { USER_STATUSES } from '../users/user.model';
import * as usage from './usage.service';
import { SEND_KINDS } from './usage.model';
import { enqueue, QUEUES } from '../../queue/queues';
import { platformReport, presenceReport } from './presence.service';
import { paginationSchema } from '../../common/utils/pagination';
import { Forbidden } from '../../common/errors';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idParam = z.object({ id: oid });

const activityQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30), before: z.coerce.date().optional(), kind: z.enum(svc.ACTIVITY_KINDS).optional() });

/** Admin control center: everything here needs users:manage (organization admins). */
export const adminRouter = Router();
adminRouter.use(authenticate, authorize('users:manage'));
/** Every account: what each person did, their login and the controls for it. */
adminRouter.use('/accounts', accountsRouter);

adminRouter.get('/overview', validate({ query: z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }) }), h(async (req, res) => ok(res, await svc.teamOverview(req.auth!.orgId, req.vquery.days))));

adminRouter.get('/users/:id/activity', authorize('audit:read'), validate({ params: idParam, query: activityQuery }), h(async (req, res) => {
  ok(res, await svc.userActivity(req.auth!.orgId, req.params.id as string, req.vquery));
}));

adminRouter.post('/users/:id/sign-out', validate({ params: idParam }), h(async (req, res) => {
  const r = await svc.signOutUser(req.auth!, req.params.id as string);
  await audit(req, 'user.signed_out_by_admin', 'user', req.params.id as string, r);
  ok(res, r);
}));

adminRouter.post('/users/:id/hand-over', validate({
  params: idParam,
  body: z.object({ toUserId: oid, tasks: z.boolean().default(true), conversations: z.boolean().default(true), contacts: z.boolean().default(false) }),
}), h(async (req, res) => {
  const r = await svc.handOverWork(req.auth!, req.params.id as string, req.body.toUserId, req.body);
  await audit(req, 'user.work_handed_over', 'user', req.params.id as string, { toUserId: req.body.toUserId, ...r });
  ok(res, r);
}));

adminRouter.post('/tasks/bulk', validate({
  body: z.object({ ids: z.array(oid).min(1).max(500), action: z.enum(['reassign', 'complete', 'cancel', 'reopen']), assignedTo: oid.nullable().optional() }),
}), h(async (req, res) => {
  const r = await svc.bulkTasks(req.auth!.orgId, req.body);
  await audit(req, `task.bulk_${req.body.action}`, 'task', undefined, { count: r.modified, assignedTo: req.body.assignedTo });
  ok(res, r);
}));

// ---------- Sending & usage: daily records, bulk sends, every message ----------
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const person = z.union([oid, z.literal('automation')]);
const range = z.object({ from: day, to: day });
const channel = z.enum(['whatsapp', 'email']);
const messageQuery = z.object({
  from: day.optional(), to: day.optional(), userId: person.optional(), campaignId: oid.optional(), channel: channel.optional(),
  status: z.enum(['queued', 'pending_approval', 'sent', 'delivered', 'read', 'failed', 'blocked', 'cancelled']).optional(), kind: z.enum(SEND_KINDS).optional(),
});
const pageQ = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(50) });

adminRouter.get('/usage', validate({ query: range.extend({ userId: person.optional(), channel: channel.optional() }) }), h(async (req, res) => ok(res, await usage.usageReport(req.auth!.orgId, req.vquery))));
adminRouter.get('/usage/export', validate({ query: range.extend({ userId: person.optional() }) }), h(async (req, res) => {
  const csv = await usage.usageCsv(req.auth!.orgId, req.vquery);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="usage-${req.vquery.from}-to-${req.vquery.to}.csv"`);
  res.send(`\uFEFF${csv}`);
}));
adminRouter.post('/usage/rebuild', h(async (req, res) => {
  await enqueue(QUEUES.analytics, 'usage-backfill', { organizationId: req.auth!.orgId }, { idempotencyKey: `usage-backfill-${req.auth!.orgId}-${Date.now()}` });
  await audit(req, 'usage.rebuild_requested', 'organization', req.auth!.orgId);
  ok(res, { queued: true });
}));
adminRouter.get('/users/:id/usage', validate({ params: z.object({ id: person }), query: range }), h(async (req, res) => ok(res, await usage.userUsage(req.auth!.orgId, req.params.id as string, req.vquery))));
adminRouter.get('/sends', validate({ query: pageQ.extend({ from: day.optional(), to: day.optional(), userId: oid.optional(), channel: channel.optional(), status: z.string().max(30).optional() }) }), h(async (req, res) => {
  const r = await usage.listBulkSends(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
adminRouter.get('/messages', validate({ query: pageQ.extend(messageQuery.shape) }), h(async (req, res) => {
  const r = await usage.listMessageRecords(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
adminRouter.get('/messages/export', validate({ query: messageQuery }), h(async (req, res) => {
  await audit(req, 'messages.exported', 'organization', req.auth!.orgId, req.vquery);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="message-records.csv"');
  for await (const chunk of usage.messageRecordsCsv(req.auth!.orgId, req.vquery)) res.write(chunk);
  res.end();
}));

// ---------- who is working, and whose data is whose ----------
adminRouter.get('/presence', validate({ query: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }) }), h(async (req, res) => ok(res, await presenceReport(req.auth!.orgId, req.vquery.days))));
adminRouter.get('/data', h(async (req, res) => ok(res, await svc.dataInventory(req.auth!.orgId))));
/** Every signup, across organizations: the .env admin and super admins only. */
const ownerOnly = h(async (req, _res, next) => {
  if (!req.auth!.platformOwner) throw Forbidden('Only the platform owner can see signups from every organization');
  next();
});
adminRouter.get('/signups', ownerOnly, validate({ query: paginationSchema.extend({ method: z.enum(['email', 'google', 'invitation', 'setup', 'unknown']).optional(), status: z.enum(USER_STATUSES).optional() }) }), h(async (req, res) => {
  const r = await signups.listSignups(req.vquery);
  ok(res, r.items, r.meta);
}));
adminRouter.get('/signups/:id/activity', ownerOnly, validate({ params: idParam, query: activityQuery }), h(async (req, res) => ok(res, await signups.signupActivity(req.params.id as string, req.vquery))));
/** Written to the log of the new account's own organization, like every other change to an account. */
const logDecision = (req: Request, action: string, r: { orgId: string; email: string }, reason?: string) => {
  req.audited = true;
  return recordAudit({ orgId: r.orgId, actorId: req.auth!.userId, actorEmail: req.auth!.email, action, resourceType: 'user', resourceId: req.params.id as string, metadata: { email: r.email, ...(reason ? { reason } : {}) }, ip: req.ip, requestId: req.requestId });
};
adminRouter.post('/signups/:id/accept', ownerOnly, validate({ params: idParam }), h(async (req, res) => {
  const r = await acceptSignup(req.auth!, req.params.id as string);
  await logDecision(req, 'signup.accepted', r);
  ok(res, { email: r.email, emailDelivered: r.emailDelivered });
}));
adminRouter.post('/signups/:id/reject', ownerOnly, validate({ params: idParam, body: z.object({ reason: z.string().trim().max(300).optional() }) }), h(async (req, res) => {
  const r = await rejectSignup(req.auth!, req.params.id as string, req.body.reason);
  await logDecision(req, 'signup.rejected', r, req.body.reason);
  ok(res, { email: r.email, emailDelivered: r.emailDelivered });
}));
/** Whole platform (every organization): super admins only. */
adminRouter.get('/platform', h(async (req, res) => {
  if (req.auth!.role !== 'super_admin') throw Forbidden('Only the platform owner (super admin) can see every organization');
  ok(res, await platformReport());
}));

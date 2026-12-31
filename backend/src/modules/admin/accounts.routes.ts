import { Router, type Request } from 'express';
import { z } from 'zod';
import { authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { recordAudit } from '../audit-logs/audit-logs.service';
import { passwordSchema } from '../auth/auth.validators';
import { USER_STATUSES } from '../users/user.model';
import { ROLES } from '../permissions/permissions';
import { ACTIVITY_KINDS } from './admin.service';
import { SEND_KINDS } from './usage.model';
import * as svc from './accounts.service';

const params = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const page = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(25) });
const status = z.enum(['active', 'disabled']);

/** Written to the log of the account's own organization, so its admins can see who changed what. */
const log = (req: Request, orgId: string, action: string, id: string, metadata?: Record<string, unknown>) => {
  req.audited = true;
  return recordAudit({ orgId, actorId: req.auth!.userId, actorEmail: req.auth!.email, action, resourceType: 'user', resourceId: id, metadata, ip: req.ip, requestId: req.requestId });
};
const idOf = (req: Request) => req.params.id as string;

/** Mounted under /admin, which already requires users:manage. */
export const accountsRouter = Router();

accountsRouter.get('/', validate({ query: page.extend({ search: z.string().trim().max(200).optional(), role: z.enum(ROLES).optional(), status: z.enum(USER_STATUSES).optional(), from: day, to: day, sort: z.enum(svc.ACCOUNT_SORTS).default('last_seen') }) }), h(async (req, res) => {
  const r = await svc.listAccounts(req.auth!, req.vquery);
  ok(res, r.items, r.meta);
}));
accountsRouter.get('/:id', validate({ params }), h(async (req, res) => ok(res, await svc.accountDetail(req.auth!, idOf(req)))));
accountsRouter.get('/:id/work', validate({ params, query: z.object({ from: day, to: day, period: z.enum(svc.PERIODS).default('day') }) }), h(async (req, res) => ok(res, await svc.accountWork(req.auth!, idOf(req), req.vquery))));
accountsRouter.get('/:id/messages', validate({ params, query: page.extend({
  from: day.optional(), to: day.optional(), channel: z.enum(['whatsapp', 'email']).optional(), kind: z.enum(SEND_KINDS).optional(),
  status: z.enum(['queued', 'pending_approval', 'sent', 'delivered', 'read', 'failed', 'blocked', 'cancelled']).optional(),
}) }), h(async (req, res) => {
  const r = await svc.accountMessages(req.auth!, idOf(req), req.vquery);
  ok(res, r.items, r.meta);
}));
accountsRouter.get('/:id/searches', validate({ params, query: page }), h(async (req, res) => {
  const r = await svc.accountSearches(req.auth!, idOf(req), req.vquery);
  ok(res, r.items, r.meta);
}));
accountsRouter.get('/:id/activity', authorize('audit:read'), validate({ params, query: z.object({ limit: z.coerce.number().int().min(1).max(100).default(30), before: z.coerce.date().optional(), kind: z.enum(ACTIVITY_KINDS).optional() }) }), h(async (req, res) => ok(res, await svc.accountActivity(req.auth!, idOf(req), req.vquery))));

accountsRouter.patch('/:id', validate({ params, body: z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.email('Enter a valid email address').transform((e) => e.trim().toLowerCase()).optional(),
  phone: z.string().trim().max(40).optional(),
  jobTitle: z.string().trim().max(80).optional(),
  role: z.enum(ROLES).optional(),
  status: status.optional(),
}).refine((b) => Object.values(b).some((v) => v !== undefined), 'Nothing to change') }), h(async (req, res) => {
  const r = await svc.updateAccount(req.auth!, idOf(req), req.body);
  await log(req, r.orgId, 'user.account_changed_by_admin', idOf(req), req.body);
  ok(res, r.account);
}));
accountsRouter.post('/:id/password', validate({ params, body: z.object({ password: passwordSchema }) }), h(async (req, res) => {
  const r = await svc.setAccountPassword(req.auth!, idOf(req), req.body.password);
  await log(req, r.orgId, 'user.password_set_by_admin', idOf(req)); // never the password itself
  ok(res, { changed: true });
}));
accountsRouter.post('/:id/reset-link', validate({ params }), h(async (req, res) => {
  const { orgId, ...r } = await svc.sendAccountResetLink(req.auth!, idOf(req));
  await log(req, orgId, 'user.reset_link_sent_by_admin', idOf(req), { delivered: r.delivered });
  ok(res, r);
}));
accountsRouter.post('/:id/sign-out', validate({ params }), h(async (req, res) => {
  const { orgId, ...r } = await svc.signOutAccount(req.auth!, idOf(req));
  await log(req, orgId, 'user.signed_out_by_admin', idOf(req), r);
  ok(res, r);
}));

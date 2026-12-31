import { Router } from 'express';
import { z } from 'zod';
import { authorize } from '../../../middleware/auth';
import { validate } from '../../../middleware/validate';
import { asyncHandler as h } from '../../../common/utils/async-handler';
import { ok } from '../../../common/responses';
import { NotFound } from '../../../common/errors';
import { audit } from '../../audit-logs/audit-logs.service';
import { OrganizationModel } from '../../organizations/organization.model';
import { checkContact, startCheck } from './contact-check.service';
import { emailHealth } from './email-health.service';

/** Mounted under /email/health (already signed in). */
export const emailHealthRouter = Router();

emailHealthRouter.get('/', authorize('campaigns:read'), validate({ query: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }) }), h(async (req, res) => ok(res, await emailHealth(req.auth!.orgId, req.vquery.days))));

/** Checks the contacts' addresses now. Sends nothing to anyone. */
emailHealthRouter.post('/check', authorize('customers:write'), validate({ body: z.object({ again: z.boolean().default(false) }) }), h(async (req, res) => {
  await startCheck(req.auth!.orgId, req.body.again);
  ok(res, { started: true });
}));
emailHealthRouter.post('/check/:id', authorize('customers:write'), validate({ params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }) }), h(async (req, res) => {
  const v = await checkContact(req.auth!.orgId, req.params.id as string);
  if (!v) throw NotFound('Email address');
  ok(res, v);
}));

emailHealthRouter.put('/open-tracking', authorize('email:manage'), validate({ body: z.object({ on: z.boolean() }) }), h(async (req, res) => {
  await OrganizationModel.updateOne({ _id: req.auth!.orgId }, { $set: { 'settings.emailOpenTracking': req.body.on } });
  await audit(req, 'email_open_tracking.updated', 'organization', req.auth!.orgId, { on: req.body.on });
  ok(res, { on: req.body.on });
}));

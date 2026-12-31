import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { escapeRegex, pageMeta, paginationSchema, toSkip } from '../../common/utils/pagination';
import { NotFound } from '../../common/errors';
import { SuppressionModel, suppress } from './suppression.model';
import { forgetPast } from '../email/health/contact-check.service';
import { audit } from '../audit-logs/audit-logs.service';

export const suppressionsRouter = Router();
suppressionsRouter.use(authenticate);
suppressionsRouter.get('/', authorize('campaigns:read'), validate({ query: paginationSchema.extend({ channel: z.enum(['email', 'whatsapp']).optional() }) }), h(async (req, res) => {
  const q = req.vquery;
  const filter: Record<string, unknown> = { organizationId: req.auth!.orgId };
  if (q.channel) filter.channel = q.channel;
  if (q.search) filter.value = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([SuppressionModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).lean(), SuppressionModel.countDocuments(filter)]);
  ok(res, items, pageMeta(q, total));
}));
suppressionsRouter.post('/', authorize('campaigns:write'), validate({ body: z.object({ channel: z.enum(['email', 'whatsapp']), value: z.string().trim().min(3).max(200), note: z.string().max(300).optional() }) }), h(async (req, res) => {
  await suppress(req.auth!.orgId, req.body.channel, req.body.value, 'manual', req.body.note, req.auth!.userId);
  await audit(req, 'suppression.added', 'suppression', undefined, { channel: req.body.channel });
  created(res, { ok: true });
}));
suppressionsRouter.delete('/:id', authorize('campaigns:write'), validate({ params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }) }), h(async (req, res) => {
  const r = await SuppressionModel.findOneAndDelete({ _id: req.params.id, organizationId: req.auth!.orgId });
  if (!r) throw NotFound('Suppression');
  if (r.channel === 'email') await forgetPast(req.auth!.orgId, r.value);
  await audit(req, 'suppression.removed', 'suppression', req.params.id as string);
  ok(res, { deleted: true });
}));

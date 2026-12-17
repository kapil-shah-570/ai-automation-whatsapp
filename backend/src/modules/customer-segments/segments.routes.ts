import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { ruleSetSchema, RULE_FIELDS, OPERATORS } from './segment-rules';
import { audit } from '../audit-logs/audit-logs.service';
import * as svc from './segments.service';

export const segmentsRouter = Router();
segmentsRouter.use(authenticate);
const idP = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) });
const body = z.object({ name: z.string().trim().min(1).max(120), description: z.string().max(1000).optional(), rules: ruleSetSchema });

segmentsRouter.get('/schema', (_req, res) => { ok(res, { fields: RULE_FIELDS, operators: OPERATORS }); });
segmentsRouter.get('/', authorize('customers:read'), validate({ query: paginationSchema }), h(async (req, res) => {
  const { items, meta } = await svc.listSegments(req.auth!.orgId, req.vquery);
  ok(res, items, meta);
}));
segmentsRouter.post('/preview', authorize('customers:read'), validate({ body: z.object({ rules: ruleSetSchema }) }), h(async (req, res) => ok(res, await svc.previewRules(req.auth!.orgId, req.body.rules))));
segmentsRouter.post('/', authorize('segments:manage'), validate({ body }), h(async (req, res) => {
  const s = await svc.createSegment(req.auth!.orgId, req.auth!.userId, req.body);
  await audit(req, 'segment.created', 'segment', String(s._id));
  created(res, s);
}));
segmentsRouter.get('/:id', authorize('customers:read'), validate({ params: idP }), h(async (req, res) => ok(res, await svc.getSegment(req.auth!.orgId, req.params.id as string))));
segmentsRouter.patch('/:id', authorize('segments:manage'), validate({ params: idP, body: body.partial() }), h(async (req, res) => {
  const s = await svc.updateSegment(req.auth!.orgId, req.params.id as string, req.body);
  await audit(req, 'segment.updated', 'segment', req.params.id as string);
  ok(res, s);
}));
segmentsRouter.delete('/:id', authorize('segments:manage'), validate({ params: idP }), h(async (req, res) => {
  await svc.deleteSegment(req.auth!.orgId, req.params.id as string);
  await audit(req, 'segment.deleted', 'segment', req.params.id as string);
  ok(res, { deleted: true });
}));

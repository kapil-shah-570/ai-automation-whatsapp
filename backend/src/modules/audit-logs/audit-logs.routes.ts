import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { AUDIT_KINDS } from './audit-describe';
import { audit } from './audit-logs.service';
import * as q from './audit-query';

const range = { from: z.coerce.date().optional(), to: z.coerce.date().optional() };
const filters = z.object({
  ...range, userId: z.string().regex(/^[a-f0-9]{24}$/).optional(), kind: z.enum(AUDIT_KINDS).optional(),
  result: z.enum(['ok', 'failed']).optional(), search: z.string().trim().max(200).optional(),
});

export const auditLogsRouter = Router();
auditLogsRouter.use(authenticate, authorize('audit:read'));
auditLogsRouter.get('/', validate({ query: paginationSchema.extend(filters.shape) }), h(async (req, res) => {
  const { items, meta } = await q.listAuditLogs(req.auth!, req.vquery);
  ok(res, items, meta);
}));
auditLogsRouter.get('/people', validate({ query: paginationSchema.extend(range) }), h(async (req, res) => {
  const { items, meta } = await q.auditPeople(req.auth!, req.vquery);
  ok(res, items, meta);
}));
auditLogsRouter.get('/export', validate({ query: filters }), h(async (req, res) => {
  const csv = await q.auditLogsCsv(req.auth!, req.vquery);
  await audit(req, 'audit_log.exported', 'organization', req.auth!.orgId);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="audit-log.csv"');
  res.send(`\uFEFF${csv}`);
}));

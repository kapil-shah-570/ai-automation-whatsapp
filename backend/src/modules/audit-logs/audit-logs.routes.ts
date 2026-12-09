import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { listAuditLogs } from './audit-logs.service';

export const auditLogsRouter = Router();
const query = paginationSchema.extend({
  action: z.string().optional(), resourceType: z.string().optional(), actorId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
  from: z.coerce.date().optional(), to: z.coerce.date().optional(),
});
auditLogsRouter.get('/', authenticate, authorize('audit:read'), validate({ query }), asyncHandler(async (req, res) => {
  const { items, meta } = await listAuditLogs(req.auth!.orgId, req.vquery);
  ok(res, items, meta);
}));

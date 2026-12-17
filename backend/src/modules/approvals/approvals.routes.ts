import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { APPROVAL_STATUSES, APPROVAL_TYPES } from './approval.model';
import { commentOnApproval, decideApproval, getApproval, listApprovals } from './approvals.service';

const idParam = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) });
export const approvalsRouter = Router();
approvalsRouter.use(authenticate);
approvalsRouter.get('/', authorize('approvals:read'), validate({ query: paginationSchema.extend({ status: z.enum(APPROVAL_STATUSES).optional(), type: z.enum(APPROVAL_TYPES).optional() }) }), h(async (req, res) => {
  const r = await listApprovals(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
approvalsRouter.get('/:id', authorize('approvals:read'), validate({ params: idParam }), h(async (req, res) => ok(res, await getApproval(req.auth!.orgId, req.params.id as string))));
approvalsRouter.post('/:id/decision', authorize('approvals:decide'), validate({ params: idParam, body: z.object({ status: z.enum(['approved', 'rejected', 'changes_requested']), note: z.string().max(2000).optional() }) }), h(async (req, res) => {
  ok(res, await decideApproval(req.auth!.orgId, req.params.id as string, req.auth!.userId, req.body.status, req.body.note));
}));
approvalsRouter.post('/:id/comments', authorize('approvals:read'), validate({ params: idParam, body: z.object({ body: z.string().trim().min(1).max(2000) }) }), h(async (req, res) => {
  ok(res, await commentOnApproval(req.auth!.orgId, req.params.id as string, req.auth!.userId, req.body.body));
}));

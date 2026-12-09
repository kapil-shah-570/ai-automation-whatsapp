import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { BadRequest, NotFound } from '../../common/errors';
import { FailedJobModel } from '../../queue/dead-letter.model';
import { QUEUES, enqueue, getQueue, type QueueName } from '../../queue/queues';
import { pageMeta, paginationSchema, toSkip } from '../../common/utils/pagination';
import { audit } from '../audit-logs/audit-logs.service';

export const jobsRouter = Router();
jobsRouter.use(authenticate, authorize('settings:manage'));

/** Queue depth stats. Counts are global (queues are shared); super admins see them, org admins see their failed jobs. */
jobsRouter.get('/queues', h(async (_req, res) => {
  const stats = await Promise.all(
    (Object.values(QUEUES) as QueueName[]).map(async (name) => ({ name, counts: await getQueue(name).getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed') })),
  );
  ok(res, stats);
}));

const listQ = paginationSchema.extend({ status: z.enum(['failed', 'retried', 'discarded']).optional(), queue: z.string().optional() });
jobsRouter.get('/failed', validate({ query: listQ }), h(async (req, res) => {
  const q = req.vquery;
  const filter: Record<string, unknown> = { organizationId: req.auth!.orgId };
  if (q.status) filter.status = q.status;
  if (q.queue) filter.queue = q.queue;
  const [items, total] = await Promise.all([
    FailedJobModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).lean(),
    FailedJobModel.countDocuments(filter),
  ]);
  ok(res, items, pageMeta(q, total));
}));

const idP = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) });
/** Safe manual retry: re-enqueue with a fresh job id derived from the dead-letter record (single retry per click). */
jobsRouter.post('/failed/:id/retry', validate({ params: idP }), h(async (req, res) => {
  const rec = await FailedJobModel.findOne({ _id: req.params.id, organizationId: req.auth!.orgId });
  if (!rec) throw NotFound('Failed job');
  if (rec.status !== 'failed') throw BadRequest(`Job already ${rec.status}`);
  const job = await enqueue(rec.queue as QueueName, rec.jobName, rec.data as object, { idempotencyKey: `retry-${rec._id}-${Date.now()}` });
  rec.status = 'retried';
  rec.retriedAt = new Date();
  rec.retriedBy = req.auth!.userId as never;
  await rec.save();
  await audit(req, 'job.retried', 'failed_job', String(rec._id), { queue: rec.queue, jobName: rec.jobName });
  ok(res, { retried: true, jobId: job.id });
}));

jobsRouter.post('/failed/:id/discard', validate({ params: idP }), h(async (req, res) => {
  const r = await FailedJobModel.updateOne({ _id: req.params.id, organizationId: req.auth!.orgId, status: 'failed' }, { status: 'discarded' });
  if (!r.matchedCount) throw NotFound('Failed job');
  ok(res, { discarded: true });
}));

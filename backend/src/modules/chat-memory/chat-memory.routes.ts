import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { enqueue, QUEUES } from '../../queue/queues';
import { audit } from '../audit-logs/audit-logs.service';
import * as svc from './chat-memory.service';

/** What the AI learned from the team's past chats. Each business sees and manages only its own. */
export const chatMemoryRouter = Router();
chatMemoryRouter.use(authenticate);

chatMemoryRouter.get('/', authorize('ai:use'), h(async (req, res) => ok(res, await svc.memoryOverview(req.auth!.orgId))));

chatMemoryRouter.get('/items', authorize('ai:use'), validate({ query: paginationSchema }), h(async (req, res) => {
  const { items, meta } = await svc.listMemories(req.auth!.orgId, req.vquery);
  ok(res, items, meta);
}));

/** Learn from new chats now instead of waiting for the hourly run. */
chatMemoryRouter.post('/learn', authorize('knowledge:manage'), h(async (req, res) => {
  const orgId = req.auth!.orgId;
  await enqueue(QUEUES.ai, 'chat-memory-learn', { organizationId: orgId }, { idempotencyKey: `chat-learn-${orgId}-${Math.floor(Date.now() / 30_000)}`, attempts: 1 });
  ok(res, { queued: true });
}));

chatMemoryRouter.delete('/items/:id', authorize('knowledge:manage'), validate({ params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }) }), h(async (req, res) => {
  await svc.deleteMemory(req.auth!.orgId, req.params.id as string);
  ok(res, { deleted: true });
}));

chatMemoryRouter.delete('/', authorize('knowledge:manage'), h(async (req, res) => {
  const r = await svc.forgetAll(req.auth!.orgId);
  await audit(req, 'chat_memory.forgotten', 'chat_memory', undefined, r);
  ok(res, r);
}));

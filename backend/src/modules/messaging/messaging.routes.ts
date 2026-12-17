import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { audit } from '../audit-logs/audit-logs.service';
import { setupStatus } from './setup-status.service';
import { sendTest, testStatus } from './test-send.service';
import { messageHistory } from './history.service';

const oid = z.string().regex(/^[a-f0-9]{24}$/);

export const messagingRouter = Router();
messagingRouter.use(authenticate);

messagingRouter.get('/setup', h(async (req, res) => ok(res, await setupStatus(req.auth!.orgId))));

messagingRouter.post('/test', authorize('campaigns:write'), validate({ body: z.object({
  channel: z.enum(['whatsapp', 'email']),
  to: z.string().trim().min(3).max(200),
  name: z.string().trim().max(120).optional(),
  whatsapp: z.object({ type: z.literal('template'), template: z.object({ name: z.string().max(512), language: z.string().max(10), components: z.array(z.record(z.string(), z.unknown())).max(10).optional() }) }).optional(),
  email: z.object({ subject: z.string().trim().min(1).max(300), html: z.string().min(1).max(500_000), text: z.string().max(200_000).optional() }).optional(),
}).refine((b) => (b.channel === 'whatsapp' ? !!b.whatsapp : !!b.email), 'Write the message first') }), h(async (req, res) => {
  const r = await sendTest(req.auth!.orgId, req.auth!.userId, req.body);
  await audit(req, 'message.test_sent', 'message', r.messageId, { channel: req.body.channel });
  ok(res, r);
}));

messagingRouter.get('/test/:id', authorize('campaigns:write'), validate({ params: z.object({ id: oid }) }), h(async (req, res) => ok(res, await testStatus(req.auth!.orgId, req.params.id as string))));

messagingRouter.get('/history', authorize('conversations:read'), validate({ query: paginationSchema.extend({
  channel: z.enum(['whatsapp', 'email']).optional(),
  status: z.string().max(20).optional(),
  direction: z.enum(['inbound', 'outbound']).optional(),
  campaignId: oid.optional(),
}) }), h(async (req, res) => {
  const { items, meta } = await messageHistory(req.auth!.orgId, req.vquery);
  ok(res, items, meta);
}));

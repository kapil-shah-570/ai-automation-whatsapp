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
import { historyCounts, messageHistory, peopleHistory, PEOPLE_SHOW } from './history.service';
import { composeEmail, composeInfo, composeWhatsApp } from './compose.service';
import { htmlToSource } from '../../common/utils/rich-text';
import { emailSourceFields } from './compose.schema';



const oid = z.string().regex(/^[a-f0-9]{24}$/);

export const messagingRouter = Router();
messagingRouter.use(authenticate);

messagingRouter.get('/setup', h(async (req, res) => ok(res, await setupStatus(req.auth!.orgId))));

messagingRouter.post('/test', authorize('campaigns:write'), validate({ body: z.object({
  channel: z.enum(['whatsapp', 'email']),
  to: z.string().trim().min(3).max(200),
  name: z.string().trim().max(120).optional(),
  whatsapp: z.discriminatedUnion('type', [
    z.object({ type: z.literal('template'), template: z.object({ name: z.string().max(512), language: z.string().max(10), components: z.array(z.record(z.string(), z.unknown())).max(10).optional() }) }),
    z.object({ type: z.literal('text'), text: z.string().trim().min(1).max(8000), format: z.literal('rich').optional() }),
  ]).optional(),
  email: z.object({ subject: z.string().trim().min(1).max(300), html: z.string().min(1).max(500_000).optional(), text: z.string().max(200_000).optional(), ...emailSourceFields, purpose: z.enum(['marketing', 'service']).optional(), provider: z.string().max(40).optional(), accountKey: z.string().max(200).optional() })
    .refine((e) => !!e.html || !!e.source?.trim(), 'Write the email first').optional(),
}).refine((b) => (b.channel === 'whatsapp' ? !!b.whatsapp : !!b.email), 'Write the message first') }), h(async (req, res) => {
  const e = req.body.email;
  // Written in the editor: made into the same designed email a campaign sends.
  if (e?.source?.trim()) Object.assign(e, await composeEmail(req.auth!.orgId, e, { marketing: e.purpose === 'marketing' }));
  const r = await sendTest(req.auth!.orgId, req.auth!.userId, req.body);
  await audit(req, 'message.test_sent', 'message', r.messageId, { channel: req.body.channel });
  ok(res, r);
}));

/** The business's sign-off, name and colour, for the message editors. */
messagingRouter.get('/compose-info', authorize('campaigns:write'), h(async (req, res) => ok(res, await composeInfo(req.auth!.orgId))));

/** Live preview: exactly what a written email or WhatsApp message becomes when sent. */
messagingRouter.post('/format', authorize('campaigns:write'), validate({ body: z.object({
  channel: z.enum(['whatsapp', 'email']),
  text: z.string().max(100_000),
  ...emailSourceFields,
  purpose: z.enum(['marketing', 'service']).optional(),
}) }), h(async (req, res) => {
  const b = req.body;
  ok(res, b.channel === 'whatsapp' ? composeWhatsApp(b.text) : await composeEmail(req.auth!.orgId, { ...b, source: b.text }, { marketing: b.purpose === 'marketing' }));
}));

/** Turns an existing HTML email into editor text (to restyle an old template without losing its words). */
messagingRouter.post('/html-to-text', authorize('campaigns:write'), validate({ body: z.object({ html: z.string().min(1).max(500_000) }) }), h(async (req, res) => ok(res, { text: htmlToSource(req.body.html) })));

messagingRouter.get('/test/:id', authorize('campaigns:write'), validate({ params: z.object({ id: oid }) }), h(async (req, res) => ok(res, await testStatus(req.auth!.orgId, req.params.id as string))));

const historyFilters = z.object({
  channel: z.enum(['whatsapp', 'email']).optional(),
  direction: z.enum(['inbound', 'outbound']).optional(),
  campaignId: oid.optional(),
  importId: oid.or(z.literal('none')).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
});
messagingRouter.get('/history/counts', authorize('conversations:read'), validate({ query: historyFilters.extend({ search: z.string().trim().max(200).optional() }) }), h(async (req, res) => ok(res, await historyCounts(req.auth!.orgId, req.vquery))));
/** One line per person and channel: who needs a reply, who replied, who did not, what is still waiting. */
messagingRouter.get('/people', authorize('conversations:read'), validate({ query: paginationSchema.extend({ channel: historyFilters.shape.channel, campaignId: historyFilters.shape.campaignId, importId: historyFilters.shape.importId, show: z.enum(PEOPLE_SHOW).optional() }) }), h(async (req, res) => {
  const { items, meta } = await peopleHistory(req.auth!.orgId, req.vquery);
  ok(res, items, meta);
}));
/** status: done (sent, delivered or read), pending, problem, arrived, returned (came back), not_sent, or one exact message status. */
messagingRouter.get('/history', authorize('conversations:read'), validate({ query: paginationSchema.extend({ ...historyFilters.shape, status: z.string().max(20).optional() }) }), h(async (req, res) => {
  const { items, meta } = await messageHistory(req.auth!.orgId, req.vquery);
  ok(res, items, meta);
}));

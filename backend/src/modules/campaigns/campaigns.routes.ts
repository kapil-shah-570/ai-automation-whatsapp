import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { ruleSetSchema } from '../customer-segments/segment-rules';
import { outboundSchema } from '../whatsapp/whatsapp.routes';
import { CAMPAIGN_STATUSES } from './campaign.model';
import { MESSAGE_STATUSES } from '../conversations/message.model';
import { audit } from '../audit-logs/audit-logs.service';
import * as svc from './campaigns.service';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idParam = z.object({ id: oid });
const audienceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('all') }),
  z.object({ type: z.literal('segment'), segmentId: oid }),
  z.object({ type: z.literal('rules'), rules: ruleSetSchema }),
  z.object({ type: z.literal('customers'), customerIds: z.array(oid).min(1).max(10_000) }),
]);
const contentSchema = z.object({
  whatsapp: outboundSchema.optional(),
  email: z.object({ subject: z.string().max(300).optional(), html: z.string().max(200_000).optional(), text: z.string().max(100_000).optional(), templateId: oid.optional(), provider: z.string().optional(), accountKey: z.string().optional() }).optional(),
});
const baseSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().max(1000).optional(),
  channel: z.enum(['whatsapp', 'email']),
  audience: audienceSchema,
  content: contentSchema,
  purpose: z.enum(['marketing', 'service']).default('marketing'),
  scheduledAt: z.coerce.date().optional(),
  respectQuietHours: z.boolean().default(true),
  throttlePerMinute: z.number().int().min(1).max(1000).default(60),
});

export const campaignsRouter = Router();
campaignsRouter.use(authenticate);

campaignsRouter.get('/', authorize('campaigns:read'), validate({ query: paginationSchema.extend({ status: z.enum(CAMPAIGN_STATUSES).optional(), channel: z.enum(['whatsapp', 'email']).optional() }) }), h(async (req, res) => {
  const r = await svc.listCampaigns(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
campaignsRouter.post('/estimate', authorize('campaigns:read'), validate({ body: z.object({ channel: z.enum(['whatsapp', 'email']), audience: audienceSchema }) }), h(async (req, res) => {
  ok(res, await svc.estimateAudience(req.auth!.orgId, req.body.channel, req.body.audience));
}));
campaignsRouter.post('/', authorize('campaigns:write'), validate({ body: baseSchema }), h(async (req, res) => {
  const c = await svc.createCampaign(req.auth!.orgId, req.auth!.userId, req.body);
  await audit(req, 'campaign.created', 'campaign', String(c._id), { channel: c.channel });
  created(res, c);
}));
campaignsRouter.get('/:id', authorize('campaigns:read'), validate({ params: idParam }), h(async (req, res) => ok(res, await svc.getCampaign(req.auth!.orgId, req.params.id as string))));
campaignsRouter.patch('/:id', authorize('campaigns:write'), validate({ params: idParam, body: baseSchema.partial().omit({ channel: true }) }), h(async (req, res) => {
  const c = await svc.updateCampaign(req.auth!.orgId, req.params.id as string, req.body);
  await audit(req, 'campaign.updated', 'campaign', req.params.id as string);
  ok(res, c);
}));
campaignsRouter.delete('/:id', authorize('campaigns:write'), validate({ params: idParam }), h(async (req, res) => {
  await svc.deleteCampaign(req.auth!.orgId, req.params.id as string);
  await audit(req, 'campaign.deleted', 'campaign', req.params.id as string);
  ok(res, { deleted: true });
}));
campaignsRouter.post('/:id/launch', authorize('campaigns:send'), validate({ params: idParam, body: z.object({ scheduledAt: z.coerce.date().optional() }) }), h(async (req, res) => {
  const r = await svc.launchCampaign(req.auth!.orgId, req.params.id as string, req.auth!.userId, req.body);
  await audit(req, r.approvalRequired ? 'campaign.submitted_for_approval' : 'campaign.launched', 'campaign', req.params.id as string);
  ok(res, r);
}));
for (const action of ['pause', 'resume', 'cancel', 'send-now'] as const) {
  campaignsRouter.post(`/:id/${action}`, authorize('campaigns:send'), validate({ params: idParam }), h(async (req, res) => {
    const c = await svc.setCampaignState(req.auth!.orgId, req.params.id as string, action);
    await audit(req, `campaign.${action}`, 'campaign', req.params.id as string);
    ok(res, c);
  }));
}
campaignsRouter.get('/:id/stats', authorize('campaigns:read'), validate({ params: idParam }), h(async (req, res) => {
  await svc.getCampaign(req.auth!.orgId, req.params.id as string);
  ok(res, await svc.refreshCampaignStats(req.params.id as string));
}));
campaignsRouter.get('/:id/recipients', authorize('campaigns:read'), validate({ params: idParam, query: paginationSchema.extend({ status: z.enum(MESSAGE_STATUSES).optional() }) }), h(async (req, res) => {
  const r = await svc.campaignRecipients(req.auth!.orgId, req.params.id as string, req.vquery);
  ok(res, r.items, r.meta);
}));

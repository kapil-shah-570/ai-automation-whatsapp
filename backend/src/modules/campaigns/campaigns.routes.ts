import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { ruleSetSchema } from '../customer-segments/segment-rules';
import { outboundSchema } from '../whatsapp/whatsapp.routes';
import { emailSourceFields } from '../messaging/compose.schema';
import { CAMPAIGN_STATUSES } from './campaign.model';
import { MESSAGE_STATUSES } from '../conversations/message.model';
import { audit } from '../audit-logs/audit-logs.service';
import * as svc from './campaigns.service';
import { FOLLOW_UP_GROUPS, followUpAudience, previewAudience } from './audience-preview';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idParam = z.object({ id: oid });
/** Email: also leave out risky addresses (bad ones are always left out). */
const skipRisky = z.boolean().optional();
const audienceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('all'), skipRisky }),
  z.object({ type: z.literal('segment'), segmentId: oid, skipRisky }),
  z.object({ type: z.literal('rules'), rules: ruleSetSchema, skipRisky }),
  z.object({ type: z.literal('customers'), customerIds: z.array(oid).min(1).max(10_000), skipRisky }),
  z.object({ type: z.literal('file'), importIds: z.array(oid).min(1).max(100), sentBefore: z.enum(['yes', 'no']).optional(), skipRisky }),
]);
const contentSchema = z.object({
  whatsapp: outboundSchema.optional(),
  email: z.object({ subject: z.string().max(300).optional(), html: z.string().max(500_000).optional(), text: z.string().max(100_000).optional(), ...emailSourceFields, templateId: oid.optional(), provider: z.string().optional(), accountKey: z.string().optional() }).optional(),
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
/** Marks the selected contacts as agreed to promotions (people who unsubscribed are never changed). */
campaignsRouter.post('/opt-in', authorize('customers:write'), validate({ body: z.object({ channel: z.enum(['whatsapp', 'email']), audience: audienceSchema, confirm: z.literal(true), note: z.string().max(500).optional() }) }), h(async (req, res) => {
  const r = await svc.markAudienceOptedIn(req.auth!.orgId, req.auth!.userId, req.body.channel, req.body.audience, req.body.note);
  await audit(req, 'customer.consent_bulk_opt_in', 'customer', undefined, { channel: req.body.channel, audience: req.body.audience, updated: r.updated });
  ok(res, r);
}));
/** Each contact in a selection: will they get it, and if not, why. */
campaignsRouter.post('/audience-preview', authorize('campaigns:read'), validate({ body: z.object({
  channel: z.enum(['whatsapp', 'email']), audience: audienceSchema, purpose: z.enum(['marketing', 'service']).default('marketing'),
  needsWindow: z.boolean().optional(), show: z.enum(['all', 'will', 'skipped']).default('all'), search: z.string().max(100).optional(),
  page: z.number().int().min(1).default(1), limit: z.number().int().min(1).max(100).default(20),
}) }), h(async (req, res) => {
  const r = await previewAudience(req.auth!.orgId, req.body);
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
campaignsRouter.delete('/:id', authorize('campaigns:write'), validate({ params: idParam, query: z.object({ withMessages: z.enum(['true', 'false']).optional() }) }), h(async (req, res) => {
  const r = await svc.deleteCampaign(req.auth!.orgId, req.params.id as string, { withMessages: req.vquery.withMessages === 'true' });
  await audit(req, 'campaign.deleted', 'campaign', req.params.id as string, r);
  ok(res, r);
}));
/** Delete many sends at once: picked ones (ids), or all of a channel / purpose / status. At least one is required. */
campaignsRouter.post('/bulk-delete', authorize('campaigns:write'), validate({ body: z.object({
  ids: z.array(oid).max(500).optional(), channel: z.enum(['whatsapp', 'email']).optional(), purpose: z.enum(['marketing', 'service']).optional(),
  status: z.enum(CAMPAIGN_STATUSES).optional(), withMessages: z.boolean().default(false),
}).refine((b) => !!(b.ids?.length || b.channel || b.purpose || b.status), 'Pick sends to delete') }), h(async (req, res) => {
  const r = await svc.deleteCampaigns(req.auth!.orgId, req.body);
  await audit(req, 'campaign.bulk_deleted', 'campaign', undefined, { ...r, channel: req.body.channel, purpose: req.body.purpose, status: req.body.status, picked: req.body.ids?.length });
  ok(res, r);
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
/** People an earlier send reached (or did not), to send them another message. */
campaignsRouter.get('/:id/follow-up', authorize('campaigns:read'), validate({ params: idParam, query: z.object({ group: z.enum(FOLLOW_UP_GROUPS).default('all') }) }), h(async (req, res) => {
  ok(res, await followUpAudience(req.auth!.orgId, req.params.id as string, req.vquery.group));
}));
campaignsRouter.get('/:id/recipients', authorize('campaigns:read'), validate({ params: idParam, query: paginationSchema.extend({ status: z.enum(MESSAGE_STATUSES).optional() }) }), h(async (req, res) => {
  const r = await svc.campaignRecipients(req.auth!.orgId, req.params.id as string, req.vquery);
  ok(res, r.items, r.meta);
}));

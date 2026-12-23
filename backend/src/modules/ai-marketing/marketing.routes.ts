import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { rateLimit } from '../../middleware/rate-limit';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { BadRequest } from '../../common/errors';
import { audit } from '../audit-logs/audit-logs.service';
import { ruleSetSchema } from '../customer-segments/segment-rules';
import { createCampaign } from '../campaigns/campaigns.service';
import { createTemplate } from '../whatsapp/whatsapp.service';
import { CONTENT_STATUSES, CONTENT_TYPES } from './marketing-content.model';
import { ownsOrAdmin } from '../../common/utils/ownership';
import * as svc from './marketing.service';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idParam = z.object({ id: oid });
const briefSchema = z.object({
  goal: z.string().max(500).optional(), audience: z.string().max(500).optional(), product: z.string().max(1000).optional(), tone: z.string().max(100).optional(),
  platform: z.string().max(50).optional(), language: z.string().max(50).optional(), offer: z.string().max(500).optional(), keywords: z.string().max(300).optional(), extra: z.string().max(2000).optional(),
});
const aiLimit = rateLimit({ windowSec: 60, max: 20, prefix: 'ai-mkt', key: (req) => req.auth?.userId ?? req.ip ?? 'anon' });

export const marketingRouter = Router();
marketingRouter.use(authenticate, authorize('marketing:use'));

marketingRouter.get('/', validate({ query: paginationSchema.extend({ type: z.enum(CONTENT_TYPES).optional(), status: z.enum(CONTENT_STATUSES).optional() }) }), h(async (req, res) => {
  const r = await svc.listContent(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
marketingRouter.post('/generate', aiLimit, validate({ body: z.object({ type: z.enum(CONTENT_TYPES), title: z.string().max(200).optional(), brief: briefSchema }) }), h(async (req, res) => {
  const c = await svc.createGenerated(req.auth!.orgId, req.auth!.userId, req.body.type, req.body.brief, req.body.title);
  await audit(req, 'marketing.generated', 'marketing_content', String(c._id), { type: c.type });
  created(res, c);
}));
marketingRouter.get('/:id', validate({ params: idParam }), h(async (req, res) => {
  const c = await svc.getContent(req.auth!.orgId, req.params.id as string);
  ok(res, { ...c, canEdit: ownsOrAdmin(req.auth!, c.createdBy) });
}));
marketingRouter.post('/:id/regenerate', aiLimit, validate({ params: idParam, body: z.object({ instructions: z.string().max(1000).optional() }) }), h(async (req, res) => {
  ok(res, await svc.regenerate(req.auth!.orgId, req.params.id as string, req.auth!.userId, req.body.instructions));
}));
marketingRouter.put('/:id/content', validate({ params: idParam, body: z.object({
  title: z.string().max(200).optional(), body: z.string().max(20000).optional(), subject: z.string().max(200).optional(), cta: z.string().max(200).optional(),
  hashtags: z.array(z.string().max(60)).max(30).optional(), variants: z.array(z.string().max(500)).max(12).optional(), outline: z.array(z.string().max(500)).max(20).optional(),
  header: z.string().max(60).optional(), footer: z.string().max(60).optional(), metaDescription: z.string().max(300).optional(), slug: z.string().max(120).optional(),
}) }), h(async (req, res) => ok(res, await svc.saveEdit(req.auth!.orgId, req.params.id as string, req.auth!.userId, req.body, req.auth!))));
marketingRouter.post('/:id/restore/:n', validate({ params: z.object({ id: oid, n: z.coerce.number().int().min(1) }) }), h(async (req, res) => {
  ok(res, await svc.restoreVersion(req.auth!.orgId, req.params.id as string, Number(req.params.n), req.auth!.userId));
}));
marketingRouter.post('/:id/submit', validate({ params: idParam }), h(async (req, res) => {
  const r = await svc.submitContent(req.auth!.orgId, req.params.id as string, req.auth!.userId);
  await audit(req, r.approvalRequired ? 'marketing.submitted' : 'marketing.approved', 'marketing_content', req.params.id as string);
  ok(res, r);
}));
marketingRouter.post('/:id/archive', validate({ params: idParam }), h(async (req, res) => {
  await svc.archiveContent(req.auth!.orgId, req.params.id as string, req.auth!);
  ok(res, { archived: true });
}));
/** Deletes content for good. Only its creator or an admin. Campaigns and posts already made from it keep their own copy. */
marketingRouter.delete('/:id', validate({ params: idParam }), h(async (req, res) => {
  await svc.deleteContent(req.auth!.orgId, req.params.id as string, req.auth!);
  await audit(req, 'marketing.deleted', 'marketing_content', req.params.id as string);
  ok(res, { deleted: true });
}));

/** Approved email copy → draft email campaign (still goes through campaign launch/approval). */
marketingRouter.post('/:id/to-campaign', authorize('campaigns:write'), validate({ params: idParam, body: z.object({
  name: z.string().max(160).optional(),
  audience: z.discriminatedUnion('type', [z.object({ type: z.literal('segment'), segmentId: oid }), z.object({ type: z.literal('rules'), rules: ruleSetSchema })]),
}) }), h(async (req, res) => {
  const { content, version } = await svc.approvedVersion(req.auth!.orgId, req.params.id as string);
  if (content.type !== 'email_campaign') throw BadRequest('Only email campaign content can become an email campaign. Turn WhatsApp copy into a template first.');
  const camp = await createCampaign(req.auth!.orgId, req.auth!.userId, {
    name: req.body.name || content.title, channel: 'email', audience: req.body.audience as never, purpose: 'marketing', respectQuietHours: true, throttlePerMinute: 60,
    content: { email: { subject: version.subject ?? content.title, html: version.body ?? '' } } as never,
  });
  await svc.markUsed(String(content._id), 'campaign', String(camp._id));
  await audit(req, 'marketing.used_in_campaign', 'marketing_content', String(content._id), { campaignId: String(camp._id) });
  created(res, camp);
}));

/** Approved WhatsApp copy → WhatsApp template submitted to Meta for review (MARKETING category). */
marketingRouter.post('/:id/to-whatsapp-template', authorize('campaigns:write'), validate({ params: idParam, body: z.object({
  name: z.string().regex(/^[a-z0-9_]{1,512}$/, 'Lowercase letters, numbers and underscores only'), language: z.string().min(2).max(10).default('en_US'),
}) }), h(async (req, res) => {
  const { content, version } = await svc.approvedVersion(req.auth!.orgId, req.params.id as string);
  if (content.type !== 'whatsapp_message') throw BadRequest('Only WhatsApp message content can become a template');
  // Personalization placeholder → positional template variable.
  let body = version.body ?? '';
  const usesName = /\{\{\s*customer\.fullName[^}]*\}\}/.test(body);
  body = body.replace(/\{\{\s*customer\.fullName[^}]*\}\}/g, '{{1}}').slice(0, 1024);
  // The header, footer and buttons the AI suggested go into the template too (placeholder links are left out).
  const buttons = (version.buttons ?? []).filter((b) => b.text && (b.type === 'QUICK_REPLY' || (b.url && !b.url.startsWith(svc.LINK_PLACEHOLDER))))
    .map((b) => ({ type: b.type as 'URL' | 'QUICK_REPLY', text: String(b.text).slice(0, 25), ...(b.type === 'URL' ? { url: String(b.url) } : {}) }))
    .sort((x, y) => (x.type === y.type ? 0 : x.type === 'URL' ? -1 : 1)); // WhatsApp wants buttons of one kind together
  const t = await createTemplate(req.auth!.orgId, {
    name: req.body.name, language: req.body.language, category: 'MARKETING', bodyText: body, examples: usesName ? ['Asha'] : undefined,
    headerText: version.header?.slice(0, 60) || undefined, footerText: version.footer?.slice(0, 60) || undefined, buttons: buttons.length ? buttons : undefined,
  }, req.auth!.userId);
  await audit(req, 'marketing.template_created', 'marketing_content', String(content._id), { template: req.body.name });
  created(res, t);
}));

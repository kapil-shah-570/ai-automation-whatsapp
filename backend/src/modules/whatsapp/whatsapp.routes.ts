import { Readable } from 'node:stream';
import { Router } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { BadRequest, NotFound } from '../../common/errors';
import { pageMeta, paginationSchema, toSkip } from '../../common/utils/pagination';
import { env } from '../../config/env';
import { IntegrationLogModel, IntegrationModel } from '../integrations/integration.model';
import { getIntegration } from '../integrations/integrations.service';
import { MessageModel } from '../conversations/message.model';
import { WhatsAppTemplateModel } from './whatsapp-template.model';
import { waClient, WhatsAppApiError, type WaConfig, type WaCredentials } from './whatsapp.client';
import { createTemplate, deleteTemplate, getTemplate, submitInstantTemplate, queueWhatsAppMessage, syncTemplates, updateTemplate, USABLE_STATUSES } from './whatsapp.service';
import { assertOwnsOrAdmin, ownsOrAdmin } from '../../common/utils/ownership';
import { audit } from '../audit-logs/audit-logs.service';
import { maskSecret, randomToken, decryptJson } from '../../common/utils/crypto';
import { WebhookStateModel } from '../webhooks/webhook-state.model';
import { connectWebhook, isPublicUrl, whatsappCallbackUrl } from './webhook-setup';

export const whatsappRouter = Router();
whatsappRouter.use(authenticate);
const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idParam = z.object({ id: oid });

whatsappRouter.get('/status', authorize('whatsapp:manage'), h(async (req, res) => {
  const integ = await IntegrationModel.findOne({ organizationId: req.auth!.orgId, provider: 'whatsapp' }).lean();
  ok(res, {
    connected: integ?.status === 'connected', status: integ?.status ?? 'not_configured', lastError: integ?.lastError, lastTestedAt: integ?.lastTestedAt,
    config: integ ? { phoneNumberId: integ.config?.phoneNumberId, wabaId: integ.config?.wabaId, verified: integ.config?.verified } : null,
    webhook: { url: whatsappCallbackUrl(), verifyToken: integ?.config?.verifyToken ? maskSecret(integ.config.verifyToken) : null, platformSecretConfigured: !!env.WHATSAPP_APP_SECRET },
  });
}));

/** Settings → WhatsApp: everything needed to connect the webhook in Meta, and whether it is working. */
whatsappRouter.get('/webhook', authorize('whatsapp:manage'), h(async (req, res) => {
  const orgId = req.auth!.orgId;
  const integ = await IntegrationModel.findOne({ organizationId: orgId, provider: 'whatsapp' }).select('+credentials').lean();
  const [state, errors] = await Promise.all([
    WebhookStateModel.findOne({ organizationId: orgId, provider: 'whatsapp' }).lean(),
    IntegrationLogModel.find({ organizationId: orgId, provider: 'whatsapp', success: false, action: /^webhook/ }).sort({ createdAt: -1 }).limit(20).select('action message createdAt').lean(),
  ]);
  const token = integ?.config?.verifyToken as string | undefined;
  const appSecretSaved = !!env.WHATSAPP_APP_SECRET || (!!integ?.credentials && !!decryptJson<{ appSecret?: string }>(integ.credentials).appSecret);
  const callbackUrl = whatsappCallbackUrl();
  ok(res, {
    connected: !!integ && integ.status !== 'disconnected',
    callbackUrl, callbackUrlPublic: isPublicUrl(callbackUrl),
    verifyTokenMasked: token ? maskSecret(token) : null,
    platformTokenConfigured: !!env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
    appSecretSaved,
    verifiedAt: state?.verifiedAt ?? null, verifiedWith: state?.verifiedWith ?? null,
    lastReceivedAt: state?.lastReceivedAt ?? null, lastEventType: state?.lastEventType ?? null, received: state?.received ?? 0,
    lastErrorAt: state?.lastErrorAt ?? null, lastError: state?.lastError ?? null,
    errors: errors.map((e) => ({ action: e.action, message: e.message, at: e.createdAt })),
  });
}));

/** Sets up the webhook in Meta (callback URL, verify token, fields, account link) without anyone opening Meta. */
whatsappRouter.post('/webhook/connect', authorize('whatsapp:manage'), validate({ body: z.object({ replace: z.boolean().optional() }) }), h(async (req, res) => {
  const r = await connectWebhook(req.auth!.orgId, { replace: req.body.replace }).catch((e: unknown) => {
    throw e instanceof WhatsAppApiError ? BadRequest(`Meta refused the webhook setup: ${e.message}`) : e;
  });
  if (r.connected) await audit(req, 'whatsapp.webhook_connected', 'integration', undefined, { callbackUrl: r.callbackUrl });
  ok(res, r);
}));

/** Generate (or regenerate) this organization's verify token. Meta must verify the callback again afterwards. */
whatsappRouter.post('/webhook/token', authorize('whatsapp:manage'), h(async (req, res) => {
  const token = randomToken(24);
  const r = await IntegrationModel.updateOne({ organizationId: req.auth!.orgId, provider: 'whatsapp' }, { $set: { 'config.verifyToken': token } });
  if (!r.matchedCount) throw NotFound('WhatsApp connection (connect WhatsApp first)');
  await WebhookStateModel.updateOne({ organizationId: req.auth!.orgId, provider: 'whatsapp' }, { $unset: { verifiedAt: 1, verifiedWith: 1 } });
  await audit(req, 'whatsapp.webhook_token_regenerated', 'integration');
  ok(res, { verifyTokenMasked: maskSecret(token) });
}));

/** Shows the full verify token to an admin (to paste into Meta). Every reveal is recorded in the audit log. */
whatsappRouter.post('/webhook/token/reveal', authorize('whatsapp:manage'), h(async (req, res) => {
  const integ = await IntegrationModel.findOne({ organizationId: req.auth!.orgId, provider: 'whatsapp' }).lean();
  const token = integ?.config?.verifyToken as string | undefined;
  if (!token) throw NotFound('Verify token (generate one first)');
  await audit(req, 'whatsapp.webhook_token_revealed', 'integration');
  ok(res, { verifyToken: token });
}));

const templateBody = z.object({
  bodyText: z.string().min(1).max(1024), headerText: z.string().max(60).optional(), footerText: z.string().max(60).optional(),
  buttons: z.array(z.object({ type: z.enum(['QUICK_REPLY', 'URL']), text: z.string().max(25), url: z.url().optional() })).max(10).optional(),
  examples: z.array(z.string().max(200)).max(20).optional(),
});
const templateCategory = z.enum(['MARKETING', 'UTILITY', 'AUTHENTICATION']);

/**
 * What is stopping WhatsApp from working, learned from what actually happened: Meta's test-number refusals
 * (error 131030) and whether any customer message has ever arrived (the webhook).
 */
whatsappRouter.get('/health', authorize('campaigns:read'), h(async (req, res) => {
  const orgId = new Types.ObjectId(req.auth!.orgId);
  const weekAgo = new Date(Date.now() - 7 * 86400_000);
  const [integ, testNumberRefusals, lastInbound, delivered] = await Promise.all([
    IntegrationModel.findOne({ organizationId: orgId, provider: 'whatsapp' }).select('config').lean(),
    MessageModel.countDocuments({ organizationId: orgId, channel: 'whatsapp', 'error.code': '131030', createdAt: { $gte: weekAgo } }),
    MessageModel.findOne({ organizationId: orgId, channel: 'whatsapp', direction: 'inbound' }).sort({ createdAt: -1 }).select('createdAt').lean(),
    MessageModel.exists({ organizationId: orgId, channel: 'whatsapp', direction: 'outbound', status: { $in: ['delivered', 'read'] }, createdAt: { $gte: weekAgo } }),
  ]);
  ok(res, { testNumberLikely: integ?.config?.verified?.verifiedName === 'Test Number' || (testNumberRefusals > 0 && !delivered), testNumberRefusals, everReceived: !!lastInbound, lastInboundAt: lastInbound?.createdAt ?? null });
}));

/** Templates: anyone who can write campaigns creates them (no approval in this app; Meta reviews them). Creators edit and delete their own, admins any. */
whatsappRouter.get('/templates', authorize('campaigns:read'), validate({ query: z.object({ status: z.string().optional(), usable: z.enum(['true', 'false']).optional() }) }), h(async (req, res) => {
  // usable=true: everything that can be sent now (approved by Meta, or instant templates).
  const status = req.vquery.usable === 'true' ? { status: { $in: USABLE_STATUSES } } : req.vquery.status ? { status: req.vquery.status } : {};
  const items = await WhatsAppTemplateModel.find({ organizationId: req.auth!.orgId, ...status }).sort({ name: 1 }).populate('createdBy', 'fullName').lean();
  ok(res, items.map((t) => ({ ...t, canEdit: ownsOrAdmin(req.auth!, t.createdBy, 'whatsapp:manage') })));
}));
whatsappRouter.post('/templates/sync', authorize('campaigns:write'), h(async (req, res) => ok(res, await syncTemplates(req.auth!.orgId))));
whatsappRouter.post('/templates', authorize('campaigns:write'), validate({ body: templateBody.extend({
  mode: z.enum(['instant', 'meta']).optional(),
  name: z.string().regex(/^[a-z0-9_]{1,512}$/, 'Lowercase letters, numbers and underscores only'),
  language: z.string().min(2).max(10), category: templateCategory,
}) }), h(async (req, res) => {
  const r = await createTemplate(req.auth!.orgId, req.body, req.auth!.userId);
  await audit(req, 'whatsapp.template_created', 'whatsapp_template', r.id, { name: req.body.name });
  created(res, r);
}));
whatsappRouter.patch('/templates/:id', authorize('campaigns:write'), validate({ params: idParam, body: templateBody.extend({ category: templateCategory.optional() }) }), h(async (req, res) => {
  const t = await getTemplate(req.auth!.orgId, req.params.id as string);
  assertOwnsOrAdmin(req.auth!, t.createdBy, 'template', 'whatsapp:manage');
  const r = await updateTemplate(req.auth!.orgId, req.params.id as string, req.body, req.auth!.userId);
  await audit(req, 'whatsapp.template_updated', 'whatsapp_template', req.params.id as string, { name: t.name });
  ok(res, r);
}));
/** Send an instant template to WhatsApp for review, so it can reach anyone (not only people who wrote in 24 hours). */
whatsappRouter.post('/templates/:id/submit', authorize('campaigns:write'), validate({ params: idParam, body: z.object({ examples: z.array(z.string().trim().min(1).max(200)).max(20).optional() }) }), h(async (req, res) => {
  const t = await getTemplate(req.auth!.orgId, req.params.id as string);
  assertOwnsOrAdmin(req.auth!, t.createdBy, 'template', 'whatsapp:manage');
  const r = await submitInstantTemplate(req.auth!.orgId, req.params.id as string, req.body.examples);
  await audit(req, 'whatsapp.template_submitted', 'whatsapp_template', req.params.id as string, { name: t.name });
  ok(res, r);
}));
whatsappRouter.delete('/templates/:id', authorize('campaigns:write'), validate({ params: idParam }), h(async (req, res) => {
  const t = await getTemplate(req.auth!.orgId, req.params.id as string);
  assertOwnsOrAdmin(req.auth!, t.createdBy, 'template', 'whatsapp:manage');
  const r = await deleteTemplate(req.auth!.orgId, req.params.id as string);
  await audit(req, 'whatsapp.template_deleted', 'whatsapp_template', req.params.id as string, { name: t.name, removedFromWhatsApp: r.removedFromWhatsApp });
  ok(res, r);
}));

export const outboundSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string().min(1).max(8000), previewUrl: z.boolean().optional(), format: z.literal('rich').optional() }),
  z.object({ type: z.literal('template'), template: z.object({ name: z.string().max(512), language: z.string().max(10), components: z.array(z.record(z.string(), z.unknown())).max(10).optional() }) }),
  z.object({ type: z.enum(['image', 'document', 'video', 'audio']), media: z.object({ link: z.url().refine((u) => u.startsWith('https://'), 'Media link must be https'), caption: z.string().max(1024).optional(), filename: z.string().max(240).optional() }) }),
  z.object({ type: z.literal('interactive'), interactive: z.record(z.string(), z.unknown()) }),
]);

whatsappRouter.post('/send', authorize('conversations:reply'), validate({ body: z.object({ customerId: oid, message: outboundSchema, idempotencyKey: z.string().max(100).optional() }) }), h(async (req, res) => {
  const r = await queueWhatsAppMessage({ organizationId: req.auth!.orgId, customerId: req.body.customerId, message: req.body.message, source: 'agent', purpose: 'service', sentBy: req.auth!.userId, idempotencyKey: req.body.idempotencyKey, throwIfBlocked: true });
  created(res, r.message);
}));

whatsappRouter.get('/messages', authorize('conversations:read'), validate({ query: paginationSchema.extend({ status: z.string().optional(), direction: z.enum(['inbound', 'outbound']).optional(), source: z.string().optional(), campaignId: oid.optional() }) }), h(async (req, res) => {
  const q = req.vquery;
  const filter: Record<string, unknown> = { organizationId: req.auth!.orgId, channel: 'whatsapp' };
  if (q.status) filter.status = q.status;
  if (q.direction) filter.direction = q.direction;
  if (q.source) filter.source = q.source;
  if (q.campaignId) filter.campaignId = q.campaignId;
  const [items, total] = await Promise.all([
    MessageModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('customerId', 'fullName phone').lean(),
    MessageModel.countDocuments(filter),
  ]);
  ok(res, items, pageMeta(q, total));
}));

whatsappRouter.get('/analytics', authorize('analytics:read'), validate({ query: z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }) }), h(async (req, res) => {
  const from = req.vquery.from ?? new Date(Date.now() - 30 * 86400_000);
  const to = req.vquery.to ?? new Date();
  const match = { organizationId: new Types.ObjectId(req.auth!.orgId), channel: 'whatsapp', createdAt: { $gte: from, $lte: to } };
  const [byStatus, byDay, topErrors] = await Promise.all([
    MessageModel.aggregate([{ $match: match }, { $group: { _id: { direction: '$direction', status: '$status' }, count: { $sum: 1 } } }]),
    MessageModel.aggregate([{ $match: match }, { $group: { _id: { day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, direction: '$direction' }, count: { $sum: 1 } } }, { $sort: { '_id.day': 1 } }]),
    MessageModel.aggregate([{ $match: { ...match, status: { $in: ['failed', 'blocked'] } } }, { $group: { _id: { code: '$error.code', message: '$error.message' }, count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 10 }]),
  ]);
  ok(res, { from, to, byStatus, byDay, topErrors, note: 'Delivery/read statuses are provider-confirmed via webhooks; read receipts depend on customer privacy settings.' });
}));

/** Streams inbound media through the API (Cloud API media URLs require the access token). */
whatsappRouter.get('/media/:messageId', authorize('conversations:read'), validate({ params: z.object({ messageId: oid }) }), h(async (req, res) => {
  const msg = await MessageModel.findOne({ _id: req.params.messageId, organizationId: req.auth!.orgId }).lean();
  if (!msg?.media?.id) throw NotFound('Media');
  const integ = await getIntegration<WaCredentials, WaConfig>(req.auth!.orgId, 'whatsapp');
  const meta = await waClient.getMedia(integ.credentials, msg.media.id);
  const file = await waClient.downloadMedia(integ.credentials, meta.url);
  // The type comes from whoever sent the file: only plain images, audio and video may show inline. Anything else
  // (an HTML or SVG "document") is a download, sandboxed, so it can never run script on this site.
  const type = String(meta.mime_type ?? 'application/octet-stream').toLowerCase();
  const inline = /^(image\/(jpeg|png|gif|webp)|audio\/[\w.+-]+|video\/[\w.+-]+)(;|$)/.test(type);
  res.setHeader('Content-Type', inline ? type : 'application/octet-stream');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${(msg.media.filename ?? msg.media.id).replace(/[^\w.-]/g, '_')}"`);
  Readable.fromWeb(file.body as never).pipe(res);
}));

import { Readable } from 'node:stream';
import { Router } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { NotFound } from '../../common/errors';
import { pageMeta, paginationSchema, toSkip } from '../../common/utils/pagination';
import { env } from '../../config/env';
import { IntegrationModel } from '../integrations/integration.model';
import { getIntegration } from '../integrations/integrations.service';
import { MessageModel } from '../conversations/message.model';
import { WhatsAppTemplateModel } from './whatsapp-template.model';
import { waClient, type WaConfig, type WaCredentials } from './whatsapp.client';
import { createTemplate, deleteTemplate, queueWhatsAppMessage, syncTemplates } from './whatsapp.service';
import { audit } from '../audit-logs/audit-logs.service';

export const whatsappRouter = Router();
whatsappRouter.use(authenticate);
const oid = z.string().regex(/^[a-f0-9]{24}$/);

whatsappRouter.get('/status', authorize('whatsapp:manage'), h(async (req, res) => {
  const integ = await IntegrationModel.findOne({ organizationId: req.auth!.orgId, provider: 'whatsapp' }).lean();
  ok(res, {
    connected: integ?.status === 'connected', status: integ?.status ?? 'not_configured', lastError: integ?.lastError, lastTestedAt: integ?.lastTestedAt,
    config: integ ? { phoneNumberId: integ.config?.phoneNumberId, wabaId: integ.config?.wabaId, verified: integ.config?.verified } : null,
    webhook: { url: `${env.API_PUBLIC_URL}/api/v1/webhooks/whatsapp`, verifyToken: integ?.config?.verifyToken ?? null, platformSecretConfigured: !!env.WHATSAPP_APP_SECRET },
  });
}));

whatsappRouter.get('/templates', authorize('campaigns:read'), validate({ query: z.object({ status: z.string().optional() }) }), h(async (req, res) => {
  ok(res, await WhatsAppTemplateModel.find({ organizationId: req.auth!.orgId, ...(req.vquery.status ? { status: req.vquery.status } : {}) }).sort({ name: 1 }).lean());
}));
whatsappRouter.post('/templates/sync', authorize('whatsapp:manage'), h(async (req, res) => ok(res, await syncTemplates(req.auth!.orgId))));
whatsappRouter.post('/templates', authorize('whatsapp:manage'), validate({ body: z.object({
  name: z.string().regex(/^[a-z0-9_]{1,512}$/, 'Lowercase letters, numbers and underscores only'),
  language: z.string().min(2).max(10), category: z.enum(['MARKETING', 'UTILITY', 'AUTHENTICATION']),
  bodyText: z.string().min(1).max(1024), headerText: z.string().max(60).optional(), footerText: z.string().max(60).optional(),
  buttons: z.array(z.object({ type: z.enum(['QUICK_REPLY', 'URL']), text: z.string().max(25), url: z.url().optional() })).max(10).optional(),
  examples: z.array(z.string().max(200)).max(20).optional(),
}) }), h(async (req, res) => {
  const r = await createTemplate(req.auth!.orgId, req.body);
  await audit(req, 'whatsapp.template_created', 'whatsapp_template', r.id, { name: req.body.name });
  created(res, r);
}));
whatsappRouter.delete('/templates/:name', authorize('whatsapp:manage'), validate({ params: z.object({ name: z.string().regex(/^[a-z0-9_]{1,512}$/) }) }), h(async (req, res) => {
  await deleteTemplate(req.auth!.orgId, req.params.name as string);
  await audit(req, 'whatsapp.template_deleted', 'whatsapp_template', req.params.name as string);
  ok(res, { deleted: true });
}));

export const outboundSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string().min(1).max(4096), previewUrl: z.boolean().optional() }),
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
  res.setHeader('Content-Type', meta.mime_type);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('Content-Disposition', `inline; filename="${(msg.media.filename ?? msg.media.id).replace(/[^\w.-]/g, '_')}"`);
  Readable.fromWeb(file.body as never).pipe(res);
}));

import { emailSourceFields } from '../messaging/compose.schema';
import { composeEmail, type EmailSource } from '../messaging/compose.service';
import { htmlToSource } from '../../common/utils/rich-text';
import express, { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { escapeRegex, pageMeta, paginationSchema, toSkip } from '../../common/utils/pagination';
import { BadRequest, Conflict, NotFound } from '../../common/errors';
import { env } from '../../config/env';
import { EmailTemplateModel } from './templates/email-template.model';
import { publicLogoRouter } from './footer/footer-logo';
import { emailHealthRouter } from './health/email-health.routes';
import { openTrackingRouter } from './health/open-tracking';
import { emailFooterRouter } from './footer/email-footer.routes';
import { emailStarters } from './templates/email-starters';
import { bestSender, senderRank } from './sending/sender';
import { queueEmail, resolveEmailAccount, sentTodayFrom, verifyUnsubscribeToken } from './sending/email.service';
import { checkEmailContent, checkSenderDomain, dailyCapFor, daysToSend } from './sending/deliverability';
import { cacheGetOrSet } from '../../database/redis';
import { EMAIL_PROVIDERS } from './providers/email.providers';
import { IntegrationModel } from '../integrations/integration.model';
import { MessageModel, MESSAGE_STATUSES } from '../conversations/message.model';
import { MailboxStateModel } from './receiving/email-inbound';
import { CustomerModel } from '../customers/customer.model';
import { setConsent } from '../customers/customers.service';
import { audit } from '../audit-logs/audit-logs.service';
import { rateLimit } from '../../middleware/rate-limit';
import { assertOwnsOrAdmin, ownsOrAdmin } from '../../common/utils/ownership';
import { Types } from 'mongoose';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idParam = z.object({ id: oid });
const templateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  subject: z.string().trim().min(1).max(300),
  html: z.string().max(500_000).optional(),
  text: z.string().max(100_000).optional(),
  category: z.enum(['marketing', 'transactional', 'follow_up']).default('marketing'),
  ...emailSourceFields,
});

/** A template written in the editor gets its designed HTML and plain text made from the formatted text. */
const withHtml = async <T extends { html?: string; text?: string; category?: string } & Partial<EmailSource>>(orgId: string, body: T, category?: string) => {
  if (body.source?.trim()) Object.assign(body, await composeEmail(orgId, body as EmailSource, { marketing: (body.category ?? category) === 'marketing' }));
  return body;
};

export const emailRouter = Router();
emailRouter.use(authenticate);
emailRouter.use('/footer', emailFooterRouter);
emailRouter.use('/health', emailHealthRouter);

/** Connected sender accounts + the webhook URLs to configure at each provider. */
emailRouter.get('/accounts', authorize('campaigns:read'), h(async (req, res) => {
  const docs = await IntegrationModel.find({ organizationId: req.auth!.orgId, provider: { $in: EMAIL_PROVIDERS } }).sort({ createdAt: 1 }).lean();
  const best = bestSender(docs.filter((d) => d.status === 'connected'));
  ok(res, docs.map((d) => ({
    id: d._id, provider: d.provider, accountKey: d.accountKey, status: d.status, fromEmail: (d.config as { fromEmail?: string })?.fromEmail, lastError: d.lastError,
    /** Used when no sender is chosen. */ isDefault: d === best,
    /** A personal address (gmail.com…): low daily limit, bulk mail often goes to spam. */ personal: senderRank(d) >= 20,
    webhookUrl: d.provider === 'resend' || d.provider === 'ses' ? `${env.API_PUBLIC_URL}/api/v1/webhooks/email/${d.provider}/${d._id}` : null,
  })));
}));

/** Support mailboxes: when each was last checked, how many emails went to the Inbox and why others were skipped. */
emailRouter.get('/mailboxes', authorize('conversations:read'), h(async (req, res) => {
  const orgId = req.auth!.orgId;
  const [boxes, states] = await Promise.all([
    IntegrationModel.find({ organizationId: orgId, provider: 'mailbox', status: { $ne: 'disconnected' } }).select('accountKey status lastError').lean(),
    MailboxStateModel.find({ organizationId: orgId }).lean({ flattenMaps: true }),
  ]);
  ok(res, boxes.map((b) => {
    const st = states.find((x) => x.accountKey === b.accountKey);
    return { address: b.accountKey, status: b.status, lastCheckedAt: st?.lastPolledAt ?? null, error: st?.lastError || b.lastError || null, received: st?.received ?? 0, returned: st?.returned ?? 0, skipped: st?.ignored ?? 0, skippedBy: st?.skippedBy ?? {} };
  }));
}));
emailRouter.get('/templates', authorize('campaigns:read'), validate({ query: paginationSchema.extend({ category: z.enum(['marketing', 'transactional', 'follow_up']).optional() }) }), h(async (req, res) => {
  const q = req.vquery;
  const filter: Record<string, unknown> = { organizationId: req.auth!.orgId };
  if (q.category) filter.category = q.category;
  if (q.search) filter.name = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([EmailTemplateModel.find(filter).sort({ updatedAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('createdBy', 'fullName').lean(), EmailTemplateModel.countDocuments(filter)]);
  ok(res, items.map((t) => ({ ...t, canEdit: ownsOrAdmin(req.auth!, t.createdBy) })), pageMeta(q, total));
}));
/** Ready-made professional designs (in the business's colour, with its logo) to start a template from. */
emailRouter.get('/templates/starters', authorize('campaigns:read'), h(async (req, res) => ok(res, await emailStarters(req.auth!.orgId))));
emailRouter.get('/templates/:id', authorize('campaigns:read'), validate({ params: idParam }), h(async (req, res) => {
  const t = await EmailTemplateModel.findOne({ _id: req.params.id, organizationId: req.auth!.orgId }).lean();
  if (!t) throw NotFound('Email template');
  ok(res, t);
}));
emailRouter.post('/templates', authorize('campaigns:write'), validate({ body: templateSchema }), h(async (req, res) => {
  try {
    await withHtml(req.auth!.orgId, req.body);
    if (!req.body.html?.trim()) throw BadRequest('Write the email first');
    const t = await new EmailTemplateModel({ ...req.body, organizationId: req.auth!.orgId, createdBy: req.auth!.userId }).save();
    await audit(req, 'email_template.created', 'email_template', String(t._id));
    created(res, t.toObject());
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw Conflict('A template with this name already exists');
    throw err;
  }
}));
emailRouter.patch('/templates/:id', authorize('campaigns:write'), validate({ params: idParam, body: templateSchema.partial() }), h(async (req, res) => {
  const own = await EmailTemplateModel.findOne({ _id: req.params.id, organizationId: req.auth!.orgId }).select('createdBy category source design banner colors preheader').lean();
  if (!own) throw NotFound('Email template');
  assertOwnsOrAdmin(req.auth!, own.createdBy, 'template');
  // Changing only the category or design of an editor template re-makes its HTML from the saved text.
  const b = req.body as Record<string, unknown> & Partial<EmailSource>;
  if (b.source === undefined && own.source && (b.design || b.banner || b.colors || b.preheader !== undefined || b.category)) b.source = own.source;
  if (b.source?.trim()) await withHtml(req.auth!.orgId, Object.assign(b, { design: b.design ?? own.design ?? 'letter', banner: b.banner ?? own.banner ?? undefined, colors: b.colors ?? own.colors ?? undefined, preheader: b.preheader ?? own.preheader ?? undefined }), own.category);
  if (b.html !== undefined && !String(b.html).trim()) throw BadRequest('Write the email first');
  const t = await EmailTemplateModel.findOneAndUpdate({ _id: req.params.id, organizationId: req.auth!.orgId }, { $set: req.body }, { returnDocument: 'after', runValidators: true }).lean();
  if (!t) throw NotFound('Email template');
  await audit(req, 'email_template.updated', 'email_template', req.params.id as string);
  ok(res, t);
}));
/**
 * Copies a template (the original is never changed). With restyle, an old HTML template's words are moved into
 * the editor and given the brand design: headings, bold, links, buttons and images are kept.
 */
emailRouter.post('/templates/:id/duplicate', authorize('campaigns:write'), validate({ params: idParam, body: z.object({ restyle: z.boolean().optional(), name: z.string().trim().min(1).max(120).optional() }) }), h(async (req, res) => {
  const orgId = req.auth!.orgId;
  const src = await EmailTemplateModel.findOne({ _id: req.params.id, organizationId: orgId }).lean();
  if (!src) throw NotFound('Email template');
  const base = (req.body.name ?? `${src.name} (${req.body.restyle ? 'new design' : 'copy'})`).slice(0, 120);
  let name = base;
  for (let i = 2; await EmailTemplateModel.exists({ organizationId: orgId, name }); i++) name = `${base.slice(0, 112)} ${i}`;
  const content: Record<string, unknown> = { subject: src.subject, html: src.html, text: src.text, source: src.source, design: src.design, banner: src.banner, colors: src.colors, preheader: src.preheader };
  if (req.body.restyle) {
    const source = src.source?.trim() ? src.source : htmlToSource(src.html);
    if (!source) throw BadRequest('This template has no text to restyle.');
    Object.assign(content, { source, design: 'branded', banner: src.banner?.title ? src.banner : { title: src.subject.replace(/\{\{[^}]*\}\}/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) } });
    Object.assign(content, await composeEmail(orgId, content as unknown as EmailSource, { marketing: src.category === 'marketing' }));
  }
  const t = await new EmailTemplateModel({ ...content, name, category: src.category, organizationId: orgId, createdBy: req.auth!.userId }).save();
  await audit(req, 'email_template.created', 'email_template', String(t._id), { copiedFrom: req.params.id, restyle: !!req.body.restyle });
  created(res, t.toObject());
}));
emailRouter.delete('/templates/:id', authorize('campaigns:write'), validate({ params: idParam }), h(async (req, res) => {
  const own = await EmailTemplateModel.findOne({ _id: req.params.id, organizationId: req.auth!.orgId }).select('createdBy').lean();
  if (!own) throw NotFound('Email template');
  assertOwnsOrAdmin(req.auth!, own.createdBy, 'template');
  const r = await EmailTemplateModel.deleteOne({ _id: req.params.id, organizationId: req.auth!.orgId });
  if (!r.deletedCount) throw NotFound('Email template');
  await audit(req, 'email_template.deleted', 'email_template', req.params.id as string);
  ok(res, { deleted: true });
}));

/** One-off email to a single customer (agent-initiated service email unless purpose says otherwise). */
emailRouter.post('/send', authorize('conversations:reply'), validate({ body: z.object({
  customerId: oid, subject: z.string().max(300).optional(), html: z.string().max(500_000).optional(), text: z.string().max(100_000).optional(),
  templateId: oid.optional(), purpose: z.enum(['service', 'marketing']).default('service'), provider: z.enum(EMAIL_PROVIDERS as [string, ...string[]]).optional(), accountKey: z.string().optional(),
}).refine((b) => b.templateId || (b.subject && b.html), 'Provide a template or subject and body') }), h(async (req, res) => {
  let { subject, html, text } = req.body as { subject?: string; html?: string; text?: string };
  if (req.body.templateId) {
    const t = await EmailTemplateModel.findOne({ _id: req.body.templateId, organizationId: req.auth!.orgId }).lean();
    if (!t) throw NotFound('Email template');
    subject ||= t.subject; html ||= t.html; text ||= t.text ?? undefined;
  }
  const r = await queueEmail({ organizationId: req.auth!.orgId, customerId: req.body.customerId, subject: subject!, html: html!, text, source: 'agent', purpose: req.body.purpose, sentBy: req.auth!.userId, provider: req.body.provider, accountKey: req.body.accountKey, throwIfBlocked: true });
  await audit(req, 'email.sent', 'message', String(r.message?._id), { customerId: req.body.customerId });
  created(res, r.message);
}));

emailRouter.get('/messages', authorize('conversations:read'), validate({ query: paginationSchema.extend({ status: z.enum(MESSAGE_STATUSES).optional(), customerId: oid.optional(), campaignId: oid.optional() }) }), h(async (req, res) => {
  const q = req.vquery;
  const filter: Record<string, unknown> = { organizationId: req.auth!.orgId, channel: 'email' };
  for (const k of ['status', 'customerId', 'campaignId'] as const) if (q[k]) filter[k] = q[k];
  if (q.search) filter.subject = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([
    MessageModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).select('-body').populate('customerId', 'fullName email').lean(),
    MessageModel.countDocuments(filter),
  ]);
  ok(res, items, pageMeta(q, total));
}));

emailRouter.get('/analytics', authorize('analytics:read'), validate({ query: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }) }), h(async (req, res) => {
  const since = new Date(Date.now() - req.vquery.days * 86_400_000);
  const rows = await MessageModel.aggregate<{ _id: string; n: number }>([
    { $match: { organizationId: new Types.ObjectId(req.auth!.orgId), channel: 'email', direction: 'outbound', createdAt: { $gte: since } } },
    { $group: { _id: '$status', n: { $sum: 1 } } },
  ]);
  const by = Object.fromEntries(rows.map((r) => [r._id, r.n])) as Record<string, number>;
  const read = by.read ?? 0; const delivered = (by.delivered ?? 0) + read; const sent = (by.sent ?? 0) + delivered;
  ok(res, { days: req.vquery.days, total: rows.reduce((s, r) => s + r.n, 0), sent, delivered, opened: read, openRateEstimated: delivered ? read / delivered : 0, failed: by.failed ?? 0, blocked: by.blocked ?? 0, queued: by.queued ?? 0 });
}));

// ---------- Inbox placement (deliverability) ----------
type SenderDoc = { provider: string; accountKey: string; status: string; config?: Record<string, unknown> };
const senderReport = async (orgId: string, d: SenderDoc, audienceSize?: number) => {
  const cfg = (d.config ?? {}) as Record<string, unknown>;
  const fromEmail = String(cfg.fromEmail ?? '');
  // DNS answers change rarely: cache 10 minutes per sender so the Send page can re-check freely.
  const domain = await cacheGetOrSet(`deliv-dns:${d.provider}:${fromEmail}:${String(cfg.dkimSelector ?? '')}`, 600, () => checkSenderDomain(fromEmail, d.provider, cfg));
  const cap = dailyCapFor(d.provider, cfg);
  const sentToday = await sentTodayFrom(orgId, d.provider, d.accountKey);
  return {
    provider: d.provider, accountKey: d.accountKey, fromEmail, status: d.status, domain,
    capacity: { dailyCap: cap.cap, reason: cap.reason ?? null, warmupDay: cap.warmupDay ?? null, sentToday, remainingToday: cap.cap === null ? null : Math.max(0, cap.cap - sentToday), daysNeeded: audienceSize ? daysToSend(audienceSize, d.provider, cfg, sentToday) : null },
  };
};

/** Every connected sender: domain DNS health and today's sending allowance. */
emailRouter.get('/deliverability', authorize('campaigns:read'), h(async (req, res) => {
  const docs = await IntegrationModel.find({ organizationId: req.auth!.orgId, provider: { $in: EMAIL_PROVIDERS } }).sort({ createdAt: 1 }).lean();
  ok(res, await Promise.all(docs.map((d) => senderReport(req.auth!.orgId, d as never))));
}));

/** Pre-send check for one email: sender domain, spam-content issues and how long the audience takes at today's limits. */
emailRouter.post('/deliverability/check', authorize('campaigns:read'), validate({ body: z.object({
  subject: z.string().max(300).default(''), html: z.string().max(500_000).default(''), text: z.string().max(100_000).optional(),
  purpose: z.enum(['marketing', 'service']).default('marketing'), provider: z.string().max(40).optional(), accountKey: z.string().max(200).optional(), audienceSize: z.number().int().min(0).max(10_000_000).optional(),
}) }), h(async (req, res) => {
  const b = req.body;
  const content = checkEmailContent({ subject: b.subject, html: b.html, text: b.text, purpose: b.purpose });
  let sender = null;
  try {
    const acc = await resolveEmailAccount(req.auth!.orgId, b.provider, b.accountKey);
    const doc = await IntegrationModel.findOne({ organizationId: req.auth!.orgId, provider: acc.provider, accountKey: acc.accountKey }).lean();
    if (doc) sender = await senderReport(req.auth!.orgId, doc as never, b.audienceSize);
  } catch { /* no sender connected: content check still useful */ }
  const order = { pass: 0, info: 0, warn: 1, fail: 2 } as const;
  const domainLevel = sender ? order[sender.domain.overall as keyof typeof order] : 1;
  const overall = content.level === 'risky' || domainLevel === 2 ? 'risky' : content.level === 'check' || domainLevel === 1 ? 'check' : 'good';
  ok(res, { overall, content, sender });
}));

// ---------- Public unsubscribe (no auth; signed token) ----------
const page = (title: string, body: string) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:system-ui,sans-serif;max-width:480px;margin:80px auto;padding:0 20px;color:#222}button{background:#111;color:#fff;border:0;padding:10px 18px;border-radius:6px;font-size:15px;cursor:pointer}</style></head><body>${body}</body></html>`;
const escapeAttr = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const publicEmailRouter = Router();
publicEmailRouter.use(publicLogoRouter, openTrackingRouter);
publicEmailRouter.use(rateLimit({ windowSec: 60, max: 30, prefix: 'unsub' }));
// GET shows a confirmation (so link scanners don't unsubscribe people); POST performs it (RFC 8058 one-click).
publicEmailRouter.get('/unsubscribe', (req, res) => {
  const token = String(req.query.token ?? '');
  if (!verifyUnsubscribeToken(token)) { res.status(400).type('html').send(page('Invalid link', '<h2>This unsubscribe link is invalid.</h2>')); return; }
  res.type('html').send(page('Unsubscribe', `<h2>Unsubscribe from emails?</h2><p>You will no longer receive marketing emails from us.</p><form method="post" action="?token=${escapeAttr(encodeURIComponent(token))}"><button type="submit">Unsubscribe</button></form>`));
});
publicEmailRouter.post('/unsubscribe', express.urlencoded({ extended: false }), h(async (req, res) => {
  const parsed = verifyUnsubscribeToken(String(req.query.token ?? ''));
  if (!parsed) { res.status(400).type('html').send(page('Invalid link', '<h2>This unsubscribe link is invalid.</h2>')); return; }
  const exists = await CustomerModel.exists({ _id: parsed.customerId, organizationId: parsed.orgId });
  if (exists) await setConsent(parsed.orgId, undefined, parsed.customerId, 'email', 'opted_out', 'unsubscribe_link', 'Unsubscribed via email link');
  res.type('html').send(page('Unsubscribed', '<h2>You have been unsubscribed.</h2><p>You will no longer receive marketing emails from us.</p>'));
}));

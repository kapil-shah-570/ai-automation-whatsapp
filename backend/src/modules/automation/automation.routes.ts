import { CustomerModel } from '../customers/customer.model';
import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { rateLimit } from '../../middleware/rate-limit';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { AppError, BadRequest, NotFound } from '../../common/errors';
import { normalizePhone } from '../../common/utils/phone';
import { normalizeEmail } from '../../common/utils/email';
import { audit } from '../audit-logs/audit-logs.service';
import { WorkflowModel, RUN_STATUSES, WORKFLOW_STATUSES } from './workflow.model';
import { EMAIL_EVENTS, NOW_FIELDS, STEP_TYPES, TRIGGER_TYPES, UPDATABLE_FIELDS, type Definition } from './workflow.types';
import { cancelRun, retryRun } from './automation.engine';
import { OrganizationModel } from '../organizations/organization.model';
import { createCustomer, findDuplicate, setConsent } from '../customers/customers.service';
import { bus } from '../../events/bus';
import { listSimpleAutomations, toggleSimpleAutomation } from './simple-automations';
import * as svc from './automation.service';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idParam = z.object({ id: oid });
/** Drafts may be incomplete; they are size-limited here and fully validated on publish. */
const draftDef = z.object({ trigger: z.unknown(), conditions: z.unknown().optional(), steps: z.array(z.unknown()).max(50).optional() }).passthrough()
  .refine((d) => JSON.stringify(d).length <= 400_000, 'Workflow definition is too large');
const settings = z.object({ allowReentry: z.boolean(), reentryCooldownHours: z.number().min(0).max(8760) }).partial();

export const automationRouter = Router();
automationRouter.use(authenticate);

automationRouter.get('/meta', authorize('automation:read'), h(async (_req, res) => ok(res, {
  triggerTypes: TRIGGER_TYPES, stepTypes: STEP_TYPES, updatableFields: UPDATABLE_FIELDS, emailEvents: EMAIL_EVENTS, nowFields: NOW_FIELDS,
})));
automationRouter.get('/stats', authorize('automation:read'), validate({ query: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }) }), h(async (req, res) => ok(res, await svc.automationStats(req.auth!.orgId, req.vquery.days))));

automationRouter.get('/templates', authorize('automation:read'), h(async (_req, res) => ok(res, svc.listTemplates())));
automationRouter.get('/simple', authorize('automation:read'), h(async (req, res) => ok(res, await listSimpleAutomations(req.auth!.orgId))));
automationRouter.post('/simple/:key', authorize('automation:manage'), validate({ params: z.object({ key: z.string().max(80) }), body: z.object({ on: z.boolean() }) }), h(async (req, res) => {
  const r = await toggleSimpleAutomation(req.auth!.orgId, req.auth!.userId, req.params.key as string, req.body.on);
  await audit(req, req.body.on ? 'workflow.activated' : 'workflow.paused', 'workflow', req.params.key as string, { simple: true });
  ok(res, r);
}));
automationRouter.post('/templates/:key/use', authorize('automation:manage'), validate({ params: z.object({ key: z.string().max(80) }), body: z.object({ name: z.string().trim().min(1).max(160).optional() }) }), h(async (req, res) => {
  const w = await svc.useTemplate(req.auth!.orgId, req.auth!.userId, req.params.key as string, req.body.name);
  await audit(req, 'workflow.created', 'workflow', String(w._id), { template: req.params.key });
  created(res, w);
}));

automationRouter.get('/workflows', authorize('automation:read'), validate({ query: paginationSchema.extend({ status: z.enum(WORKFLOW_STATUSES).optional(), search: z.string().max(100).optional(), triggerType: z.enum(TRIGGER_TYPES).optional() }) }), h(async (req, res) => {
  const r = await svc.listWorkflows(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
automationRouter.post('/workflows', authorize('automation:manage'), validate({ body: z.object({ name: z.string().trim().min(1).max(160), description: z.string().max(2000).optional(), definition: draftDef.optional(), settings: settings.optional() }) }), h(async (req, res) => {
  const w = await svc.createWorkflow(req.auth!.orgId, req.auth!.userId, req.body);
  await audit(req, 'workflow.created', 'workflow', String(w._id));
  created(res, w);
}));
automationRouter.get('/workflows/:id', authorize('automation:read'), validate({ params: idParam }), h(async (req, res) => ok(res, await svc.getWorkflow(req.auth!.orgId, req.params.id as string))));
automationRouter.patch('/workflows/:id', authorize('automation:manage'), validate({ params: idParam, body: z.object({ name: z.string().trim().min(1).max(160), description: z.string().max(2000), definition: draftDef, settings }).partial() }), h(async (req, res) => {
  const w = await svc.updateWorkflow(req.auth!.orgId, req.auth!.userId, req.params.id as string, req.body);
  await audit(req, 'workflow.updated', 'workflow', req.params.id as string, { fields: Object.keys(req.body) });
  ok(res, w);
}));
automationRouter.delete('/workflows/:id', authorize('automation:manage'), validate({ params: idParam }), h(async (req, res) => {
  await svc.deleteWorkflow(req.auth!.orgId, req.params.id as string);
  await audit(req, 'workflow.deleted', 'workflow', req.params.id as string);
  ok(res, { deleted: true });
}));
automationRouter.post('/workflows/:id/publish', authorize('automation:manage'), validate({ params: idParam, body: z.object({ note: z.string().max(500).optional() }) }), h(async (req, res) => {
  const w = await svc.publishWorkflow(req.auth!.orgId, req.auth!.userId, req.params.id as string, req.body.note);
  await audit(req, 'workflow.published', 'workflow', req.params.id as string, { version: w.publishedVersion });
  ok(res, w);
}));
for (const action of ['activate', 'pause', 'archive', 'restore'] as const) {
  automationRouter.post(`/workflows/:id/${action}`, authorize('automation:manage'), validate({ params: idParam }), h(async (req, res) => {
    const w = await svc.setWorkflowStatus(req.auth!.orgId, req.params.id as string, action);
    await audit(req, { activate: 'workflow.activated', pause: 'workflow.paused', archive: 'workflow.archived', restore: 'workflow.restored' }[action], 'workflow', req.params.id as string, action === 'archive' ? { cancelledRuns: w.cancelledRuns } : undefined);
    ok(res, w);
  }));
}
automationRouter.post('/workflows/:id/duplicate', authorize('automation:manage'), validate({ params: idParam }), h(async (req, res) => {
  const w = await svc.duplicateWorkflow(req.auth!.orgId, req.auth!.userId, req.params.id as string);
  await audit(req, 'workflow.created', 'workflow', String(w._id), { duplicatedFrom: req.params.id });
  created(res, w);
}));
automationRouter.get('/workflows/:id/versions', authorize('automation:read'), validate({ params: idParam }), h(async (req, res) => ok(res, await svc.listVersions(req.auth!.orgId, req.params.id as string))));
automationRouter.post('/workflows/:id/versions/:version/restore', authorize('automation:manage'), validate({ params: idParam.extend({ version: z.coerce.number().int().min(1) }) }), h(async (req, res) => {
  const w = await svc.restoreVersion(req.auth!.orgId, req.auth!.userId, req.params.id as string, Number(req.params.version));
  await audit(req, 'workflow.version_restored', 'workflow', req.params.id as string, { version: Number(req.params.version) });
  ok(res, w);
}));
automationRouter.get('/workflows/:id/hook', authorize('automation:manage'), validate({ params: idParam }), h(async (req, res) => ok(res, await svc.getHook(req.auth!.orgId, req.params.id as string))));
automationRouter.post('/workflows/:id/hook/rotate', authorize('automation:manage'), validate({ params: idParam }), h(async (req, res) => {
  const r = await svc.rotateHook(req.auth!.orgId, req.params.id as string);
  await audit(req, 'workflow.hook_rotated', 'workflow', req.params.id as string);
  ok(res, r);
}));
automationRouter.post('/workflows/:id/run', authorize('automation:manage'), rateLimit({ windowSec: 60, max: 30, prefix: 'wf-run' }), validate({ params: idParam, body: z.object({ customerId: oid.optional(), payload: z.record(z.string(), z.unknown()).optional() }) }), h(async (req, res) => {
  const r = await svc.runManually(req.auth!.orgId, req.auth!.userId, req.params.id as string, req.body);
  await audit(req, 'workflow.run_started', 'workflow', req.params.id as string, { runId: r.runId, customerId: req.body.customerId });
  created(res, r);
}));

automationRouter.get('/runs', authorize('automation:read'), validate({ query: paginationSchema.extend({ workflowId: oid.optional(), status: z.enum(RUN_STATUSES).optional(), customerId: oid.optional() }) }), h(async (req, res) => {
  const r = await svc.listRuns(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
automationRouter.get('/runs/:id', authorize('automation:read'), validate({ params: idParam }), h(async (req, res) => ok(res, await svc.getRun(req.auth!.orgId, req.params.id as string))));
automationRouter.post('/runs/:id/cancel', authorize('automation:manage'), validate({ params: idParam }), h(async (req, res) => {
  const r = await cancelRun(req.auth!.orgId, req.params.id as string, req.auth!.userId);
  if (!r) throw BadRequest('Run is not in progress');
  await audit(req, 'workflow.run_cancelled', 'workflow_run', req.params.id as string);
  ok(res, await svc.getRun(req.auth!.orgId, req.params.id as string));
}));
automationRouter.post('/runs/:id/retry', authorize('automation:manage'), validate({ params: idParam }), h(async (req, res) => {
  const r = await retryRun(req.auth!.orgId, req.params.id as string);
  if (!r) throw BadRequest('Only failed runs can be retried');
  await audit(req, 'workflow.run_retried', 'workflow_run', req.params.id as string);
  ok(res, await svc.getRun(req.auth!.orgId, req.params.id as string));
}));

// ---------- Public hooks: web forms and signed webhooks ----------
const verifySignature = (secret: string, header: string | undefined, raw: Buffer | undefined, toleranceSec = 300) => {
  if (!header || !raw) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.trim().split('=') as [string, string]));
  const ts = Number(parts.t);
  if (!ts || Math.abs(Date.now() / 1000 - ts) > toleranceSec || !parts.v1) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${ts}.${raw.toString('utf8')}`).digest('hex');
  const a = Buffer.from(expected); const b = Buffer.from(parts.v1);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const truthy = (v: unknown) => v === true || v === 'true' || v === 'on' || v === '1' || v === 'yes';
const getPath = (obj: unknown, path: string) => path.split('.').reduce<unknown>((a, k) => (a && typeof a === 'object' ? (a as Record<string, unknown>)[k] : undefined), obj);
const RESERVED = new Set(['fullName', 'name', 'email', 'phone', 'consent', 'consent_email', 'consent_whatsapp']);

export const hooksRouter = Router();
// Per form, and per sender address too: one visitor cannot flood an organization's contacts with fake entries.
hooksRouter.post('/:hookKey', rateLimit({ windowSec: 60, max: 120, prefix: 'wf-hook', key: (req) => String(req.params.hookKey) }),
  rateLimit({ windowSec: 600, max: 30, prefix: 'wf-hook-ip', key: (req) => `${req.ip}:${String(req.params.hookKey)}` }), h(async (req, res) => {
  const key = String(req.params.hookKey);
  if (!/^[\w-]{10,64}$/.test(key)) throw NotFound('Hook');
  const wf = await WorkflowModel.findOne({ hookKey: key, status: 'active', triggerType: { $in: ['form.submitted', 'webhook.received'] } }).select('+hookSecret organizationId triggerType publishedVersion versions').lean();
  if (!wf) throw NotFound('Hook');
  const orgId = String(wf.organizationId);
  const def = wf.versions.find((v) => v.version === wf.publishedVersion)?.definition as Definition | undefined;
  const eventId = String(req.get('Idempotency-Key') ?? req.get('X-Request-Id') ?? crypto.randomUUID()).slice(0, 100);
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

  if (def?.trigger.type === 'webhook.received') {
    if (def.trigger.config.requireSignature && !verifySignature(wf.hookSecret, req.get('X-ABA-Signature'), req.rawBody)) {
      throw new AppError(401, 'INVALID_SIGNATURE', 'Missing or invalid X-ABA-Signature');
    }
    let customerId: string | undefined;
    const email = def.trigger.config.customerEmailPath ? normalizeEmail(getPath(body, def.trigger.config.customerEmailPath)) : null;
    const org = await OrganizationModel.findById(orgId).select('settings.defaultCountry').lean();
    const phone = def.trigger.config.customerPhonePath ? normalizePhone(getPath(body, def.trigger.config.customerPhonePath), org?.settings?.defaultCountry ?? undefined) : null;
    if (email || phone) customerId = (await findDuplicate(orgId, phone, email))?._id?.toString();
    bus.emit('webhook.received', { organizationId: orgId, hookKey: key, payload: body, customerId, eventId });
    res.status(202).json({ success: true, data: { accepted: true, matchedCustomer: !!customerId } });
    return;
  }

  // Web form: create or match the contact. Consent is recorded only when explicitly given in the form.
  const org = await OrganizationModel.findById(orgId).select('settings.defaultCountry').lean();
  const email = normalizeEmail(body.email);
  const phone = normalizePhone(body.phone, org?.settings?.defaultCountry ?? undefined);
  if (!email && !phone) throw BadRequest('A valid email or phone is required');
  const name = String(body.fullName ?? body.name ?? '').trim().slice(0, 200) || email || phone!;
  const existing = await findDuplicate(orgId, phone, email);
  const customerId = existing ? String(existing._id) : String((await createCustomer(orgId, undefined, { fullName: name, email, phone, source: 'web_form' }))._id);
  const consent = (body.consent && typeof body.consent === 'object' ? body.consent : {}) as Record<string, unknown>;
  // A public form proves nothing about who filled it in: it may opt people in, but never undo an opt-out
  // (unsubscribe link, STOP, spam complaint). Those people opt in again themselves, e.g. by replying START.
  const current = existing ? await CustomerModel.findById(customerId).select('consent').lean() : null;
  const optedOut = (ch: 'email' | 'whatsapp') => (current?.consent as Record<string, { status?: string }> | undefined)?.[ch]?.status === 'opted_out';
  if (truthy(consent.email ?? body.consent_email) && email && !optedOut('email')) await setConsent(orgId, undefined, customerId, 'email', 'opted_in', 'web_form', 'Opted in via web form');
  if (truthy(consent.whatsapp ?? body.consent_whatsapp) && phone && !optedOut('whatsapp')) await setConsent(orgId, undefined, customerId, 'whatsapp', 'opted_in', 'web_form', 'Opted in via web form');
  const fields = Object.fromEntries(Object.entries(body).filter(([k, v]) => !RESERVED.has(k) && /^[\w.-]{1,60}$/.test(k) && (typeof v !== 'object' || v === null)).slice(0, 50).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 2000) : v]));
  bus.emit('form.submitted', { organizationId: orgId, formKey: key, data: { fields, email, phone, name, newCustomer: !existing }, customerId, eventId });
  res.status(202).json({ success: true, data: { accepted: true } });
}));

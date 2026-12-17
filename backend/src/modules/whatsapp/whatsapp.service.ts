import { UnrecoverableError, type Job } from 'bullmq';
import { MessageModel } from '../conversations/message.model';
import { ConversationModel } from '../conversations/conversation.model';
import { getOrCreateConversation, touchConversation } from '../conversations/conversations.service';
import { checkWhatsAppEligibility, type Purpose } from '../conversations/eligibility';
import { CustomerModel } from '../customers/customer.model';
import { logActivity } from '../customers/activity.service';
import { WhatsAppTemplateModel } from './whatsapp-template.model';
import { templateRequirements } from './template-requirements';
import { waClient, WhatsAppApiError, type WaConfig, type WaCredentials, type WaOutbound } from './whatsapp.client';
import { getIntegration, logIntegration, markIntegrationError } from '../integrations/integrations.service';
import { enqueue, QUEUES } from '../../queue/queues';
import { heldByCampaign } from '../campaigns/campaign-hold';
import { BadRequest, NotFound, Unprocessable } from '../../common/errors';
import { toWaId } from '../../common/utils/phone';
import { renderTemplate, customerTemplateVars } from '../../common/utils/template';
import { publishRealtime } from '../../events/realtime';
import { bus } from '../../events/bus';

export interface SendWhatsAppInput {
  organizationId: string;
  customerId: string;
  message: WaOutbound;
  source: 'agent' | 'ai' | 'campaign' | 'workflow' | 'system' | 'api';
  purpose?: Purpose;
  sentBy?: string;
  campaignId?: string;
  workflowRunId?: string;
  idempotencyKey?: string;
  ai?: { confidence?: number; intent?: string; sources?: string[] };
  /** Personalize {{customer.*}} placeholders in text/caption and template params. */
  personalize?: boolean;
  /** Throw when blocked (interactive sends) instead of recording a blocked message (bulk sends). */
  throwIfBlocked?: boolean;
  delayMs?: number;
}

const preview = (m: WaOutbound) =>
  m.type === 'text' ? m.text : m.type === 'template' ? `[template] ${m.template.name}` : m.type === 'interactive' ? '[interactive]' : `[${m.type}] ${m.media.caption ?? ''}`;

/** Validates a template send against the synced template (must be APPROVED; variable count). */
const validateTemplate = async (orgId: string, m: Extract<WaOutbound, { type: 'template' }>, purpose?: 'marketing' | 'service') => {
  const t = await WhatsAppTemplateModel.findOne({ organizationId: orgId, name: m.template.name, language: m.template.language }).lean();
  if (!t) throw BadRequest(`Template ${m.template.name} (${m.template.language}) is not synced. Sync templates first.`);
  if (t.status !== 'APPROVED') throw BadRequest(`Template ${m.template.name} is ${t.status}; only APPROVED templates can be sent`);
  const bodyParams = (m.template.components as { type: string; parameters?: unknown[] }[] | undefined)?.find((c) => c.type === 'body')?.parameters?.length ?? 0;
  if (bodyParams !== t.bodyVariableCount) throw BadRequest(`Template ${t.name} expects ${t.bodyVariableCount} body parameter(s), got ${bodyParams}`);
  const req = templateRequirements(t.components);
  if (req.unsupported) throw BadRequest(`Template "${t.name}": ${req.unsupported}`);
  if (req.headerMedia) {
    const header = (m.template.components as { type: string; parameters?: { type: string; [k: string]: unknown }[] }[] | undefined)?.find((c) => c.type === 'header');
    const p = header?.parameters?.[0];
    const link = p && p.type === req.headerMedia ? (p[req.headerMedia] as { link?: string } | undefined)?.link : undefined;
    if (!link) throw BadRequest(`Template "${t.name}" shows ${req.headerMedia === 'image' ? 'an' : 'a'} ${req.headerMedia} at the top. Add a public link to the ${req.headerMedia} (https://…).`);
  }
  // Meta bills and polices by template category: a marketing template is a promotion and needs marketing consent.
  if (purpose === 'service' && t.category === 'MARKETING') throw BadRequest(`Template "${t.name}" is a Marketing template, so it must be sent as a Promotion (only to contacts who agreed to marketing).`);
};

/** Checks a campaign's template before launch, so problems show up immediately instead of at send time. */
export const checkCampaignTemplate = (orgId: string, m: Extract<WaOutbound, { type: 'template' }>, purpose: 'marketing' | 'service') => validateTemplate(orgId, m, purpose);

const personalizeMessage = (m: WaOutbound, vars: Record<string, unknown>): WaOutbound => {
  if (m.type === 'text') return { ...m, text: renderTemplate(m.text, vars) };
  if (m.type === 'template') {
    const components = (m.template.components as { parameters?: { type: string; text?: string }[] }[] | undefined)?.map((c) => ({
      ...c, parameters: c.parameters?.map((p) => (p.type === 'text' && p.text ? { ...p, text: renderTemplate(p.text, vars) } : p)),
    }));
    return { ...m, template: { ...m.template, components } };
  }
  if (m.type === 'interactive') return m;
  return { ...m, media: { ...m.media, caption: m.media.caption ? renderTemplate(m.media.caption, vars) : undefined } };
};

/** Records + queues an outbound WhatsApp message after policy checks. Idempotent by idempotencyKey. */
export const queueWhatsAppMessage = async (input: SendWhatsAppInput) => {
  const orgId = input.organizationId;
  if (input.idempotencyKey) {
    const existing = await MessageModel.findOne({ organizationId: orgId, idempotencyKey: input.idempotencyKey }).lean();
    if (existing) return { message: existing, duplicate: true };
  }
  const customer = await CustomerModel.findOne({ _id: input.customerId, organizationId: orgId }).lean({ flattenMaps: true });
  if (!customer) throw NotFound('Customer');
  const purpose = input.purpose ?? (['campaign', 'workflow'].includes(input.source) ? 'marketing' : 'service');
  const isTemplate = input.message.type === 'template';
  let message = input.personalize !== false ? personalizeMessage(input.message, customerTemplateVars(customer as never)) : input.message;
  if (message.type === 'template') await validateTemplate(orgId, message, input.source === 'campaign' ? purpose : undefined);
  if (message.type === 'text' && !message.text.trim()) throw BadRequest('Message text is empty');

  const elig = await checkWhatsAppEligibility(orgId, customer, { purpose, isTemplate });
  const convo = await getOrCreateConversation(orgId, input.customerId, 'whatsapp');
  if (!elig.ok && input.throwIfBlocked) throw Unprocessable(elig.reason!, { code: elig.code });

  const doc = {
    organizationId: orgId, conversationId: convo._id, customerId: input.customerId, channel: 'whatsapp', direction: 'outbound',
    type: message.type, body: message.type === 'text' ? message.text : message.type === 'interactive' ? JSON.stringify(message.interactive).slice(0, 2000) : message.type === 'template' ? undefined : message.media.caption,
    template: message.type === 'template' ? message.template : undefined,
    media: message.type !== 'text' && message.type !== 'template' && message.type !== 'interactive' ? message.media : undefined,
    interactive: message.type === 'interactive' ? message.interactive : undefined,
    status: elig.ok ? 'queued' : 'blocked', statusHistory: [{ status: elig.ok ? 'queued' : 'blocked', at: new Date() }],
    error: elig.ok ? undefined : { code: elig.code, message: elig.reason },
    source: input.source, sentBy: input.sentBy, campaignId: input.campaignId, workflowRunId: input.workflowRunId,
    idempotencyKey: input.idempotencyKey, ai: input.ai,
  };
  let created;
  try {
    created = await new MessageModel(doc).save();
  } catch (err) {
    if ((err as { code?: number }).code === 11000 && input.idempotencyKey) {
      return { message: await MessageModel.findOne({ organizationId: orgId, idempotencyKey: input.idempotencyKey }).lean(), duplicate: true };
    }
    throw err;
  }
  message = message as WaOutbound;
  if (elig.ok) {
    await enqueue(QUEUES.whatsapp, 'send', { organizationId: orgId, messageId: String(created._id) }, { idempotencyKey: `wa-${created._id}`, delay: input.delayMs });
    await touchConversation(String(convo._id), { direction: 'outbound', preview: preview(message) });
  }
  await publishRealtime(orgId, 'message.created', { conversationId: String(convo._id), messageId: String(created._id) });
  return { message: created.toObject(), duplicate: false, blocked: !elig.ok, reason: elig.reason };
};

const toOutbound = (m: Record<string, any>): WaOutbound => { // eslint-disable-line @typescript-eslint/no-explicit-any
  switch (m.type) {
    case 'text': return { type: 'text', text: m.body };
    case 'template': return { type: 'template', template: { name: m.template.name, language: m.template.language, components: m.template.components } };
    case 'interactive': return { type: 'interactive', interactive: m.interactive };
    default: return { type: m.type, media: { link: m.media.link, caption: m.media.caption, filename: m.media.filename } };
  }
};

/** Worker: delivers a queued message via the Cloud API. Retries transient errors; permanent errors fail the message. */
export const deliverWhatsAppMessage = async (job: Job<{ organizationId: string; messageId: string }>) => {
  const msg = await MessageModel.findOne({ _id: job.data.messageId, organizationId: job.data.organizationId });
  if (!msg || msg.status !== 'queued') return { skipped: msg?.status ?? 'missing' };
  if (await heldByCampaign(msg.campaignId)) return { held: 'campaign_paused' };
  const customer = await CustomerModel.findById(msg.customerId).select('phone consent fullName').lean();
  if (!customer?.phone) {
    msg.set({ status: 'failed', error: { code: 'NO_PHONE', message: 'Customer has no phone' }, failedAt: new Date() });
    await msg.save();
    return { failed: 'no phone' };
  }
  // Re-check opt-out at send time (customer may have opted out after queueing).
  if (customer.consent?.whatsapp?.status === 'opted_out') {
    msg.set({ status: 'blocked', error: { code: 'OPTED_OUT', message: 'Customer opted out before delivery' } });
    msg.statusHistory.push({ status: 'blocked', at: new Date() });
    await msg.save();
    return { blocked: true };
  }
  let integ;
  try {
    integ = await getIntegration<WaCredentials, WaConfig>(job.data.organizationId, 'whatsapp');
  } catch (err) {
    msg.set({ status: 'failed', error: { code: 'NOT_CONFIGURED', message: (err as Error).message }, failedAt: new Date() });
    await msg.save();
    throw new UnrecoverableError('WhatsApp integration not configured');
  }
  try {
    const res = await waClient.sendMessage(integ.credentials, integ.config, toWaId(customer.phone), toOutbound(msg.toObject()));
    const now = new Date();
    msg.set({ status: 'sent', providerMessageId: res.messages?.[0]?.id, sentAt: now, error: undefined });
    msg.statusHistory.push({ status: 'sent', at: now });
    await msg.save();
    await CustomerModel.updateOne({ _id: msg.customerId }, { lastContactedAt: now, lastActivityAt: now });
    await logActivity({ organizationId: job.data.organizationId, customerId: String(msg.customerId), type: 'whatsapp_sent', title: msg.type === 'template' ? `WhatsApp template sent: ${msg.template?.name}` : 'WhatsApp message sent', body: msg.body?.slice(0, 500), actorId: msg.sentBy ? String(msg.sentBy) : undefined, refType: 'message', refId: String(msg._id) });
    await publishRealtime(job.data.organizationId, 'message.status', { messageId: String(msg._id), conversationId: String(msg.conversationId), status: 'sent' });
    bus.emit('custom.event', { organizationId: job.data.organizationId, name: 'message.status', payload: { messageId: String(msg._id), status: 'sent', campaignId: msg.campaignId ? String(msg.campaignId) : undefined } });
    return { providerMessageId: res.messages?.[0]?.id };
  } catch (err) {
    const e = err as WhatsAppApiError;
    const final = !e.retryable || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    if (e.authError) await markIntegrationError(job.data.organizationId, 'whatsapp', e.message, 'default', e.code === 190);
    await logIntegration(job.data.organizationId, 'whatsapp', 'send', false, e.message, { code: e.code, messageId: String(msg._id) });
    if (final) {
      const now = new Date();
      msg.set({ status: 'failed', error: { code: String(e.code ?? e.status ?? 'ERROR'), message: e.message }, failedAt: now });
      msg.statusHistory.push({ status: 'failed', at: now });
      await msg.save();
      await publishRealtime(job.data.organizationId, 'message.status', { messageId: String(msg._id), conversationId: String(msg.conversationId), status: 'failed' });
      bus.emit('custom.event', { organizationId: job.data.organizationId, name: 'message.status', payload: { messageId: String(msg._id), status: 'failed', campaignId: msg.campaignId ? String(msg.campaignId) : undefined } });
      if (!e.retryable) throw new UnrecoverableError(e.message);
    }
    throw err;
  }
};

export const syncTemplates = async (orgId: string) => {
  const integ = await getIntegration<WaCredentials, WaConfig>(orgId, 'whatsapp');
  const remote = await waClient.listTemplates(integ.credentials, integ.config);
  const now = new Date();
  for (const t of remote) {
    const body = (t.components as { type: string; text?: string }[] | undefined)?.find((c) => c.type === 'BODY');
    const vars = new Set((body?.text ?? '').match(/\{\{\d+\}\}/g) ?? []).size;
    await WhatsAppTemplateModel.updateOne(
      { organizationId: orgId, name: t.name, language: t.language },
      { providerId: t.id, category: t.category, status: t.status, components: t.components, rejectedReason: t.rejected_reason, qualityScore: t.quality_score?.score, bodyVariableCount: vars, lastSyncedAt: now },
      { upsert: true },
    );
  }
  await WhatsAppTemplateModel.deleteMany({ organizationId: orgId, lastSyncedAt: { $lt: now } });
  await logIntegration(orgId, 'whatsapp', 'templates.sync', true, `${remote.length} templates`);
  return { synced: remote.length };
};

export const createTemplate = async (orgId: string, input: { name: string; language: string; category: string; bodyText: string; headerText?: string; footerText?: string; buttons?: { type: 'QUICK_REPLY' | 'URL'; text: string; url?: string }[]; examples?: string[] }) => {
  const integ = await getIntegration<WaCredentials, WaConfig>(orgId, 'whatsapp');
  const components: Record<string, unknown>[] = [];
  if (input.headerText) components.push({ type: 'HEADER', format: 'TEXT', text: input.headerText });
  const varCount = new Set(input.bodyText.match(/\{\{\d+\}\}/g) ?? []).size;
  if (varCount && (input.examples?.length ?? 0) < varCount) throw BadRequest(`Provide ${varCount} example value(s) for the body variables`);
  components.push({ type: 'BODY', text: input.bodyText, ...(varCount ? { example: { body_text: [input.examples!.slice(0, varCount)] } } : {}) });
  if (input.footerText) components.push({ type: 'FOOTER', text: input.footerText });
  if (input.buttons?.length) components.push({ type: 'BUTTONS', buttons: input.buttons.map((b) => (b.type === 'URL' ? { type: 'URL', text: b.text, url: b.url } : { type: 'QUICK_REPLY', text: b.text })) });
  const res = await waClient.createTemplate(integ.credentials, integ.config, { name: input.name, language: input.language, category: input.category, components });
  await WhatsAppTemplateModel.updateOne(
    { organizationId: orgId, name: input.name, language: input.language },
    { providerId: res.id, category: res.category ?? input.category, status: res.status ?? 'PENDING', components, bodyVariableCount: varCount, lastSyncedAt: new Date() },
    { upsert: true },
  );
  await logIntegration(orgId, 'whatsapp', 'templates.create', true, input.name);
  return res;
};

export const deleteTemplate = async (orgId: string, name: string) => {
  const integ = await getIntegration<WaCredentials, WaConfig>(orgId, 'whatsapp');
  await waClient.deleteTemplate(integ.credentials, integ.config, name);
  await WhatsAppTemplateModel.deleteMany({ organizationId: orgId, name });
};

export const conversationForMessage = (id: string) => ConversationModel.findById(id).lean();

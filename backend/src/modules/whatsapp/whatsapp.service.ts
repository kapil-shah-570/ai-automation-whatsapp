import { composeWhatsApp } from '../messaging/compose.service';
import { UnrecoverableError, type Job } from 'bullmq';
import { MessageModel } from '../conversations/message.model';
import { afterSend, saveSent } from '../conversations/after-send';
import { ConversationModel } from '../conversations/conversation.model';
import { getOrCreateConversation, touchConversation } from '../conversations/conversations.service';
import { checkWhatsAppEligibility, withinServiceWindow, type Purpose } from '../conversations/eligibility';
import { CustomerModel } from '../customers/customer.model';
import { logActivity } from '../customers/activity.service';
import { WhatsAppTemplateModel } from './whatsapp-template.model';
import { templateRequirements } from './template-requirements';
import { explainWaError } from './wa-errors';
import { waClient, WhatsAppApiError, type WaConfig, type WaCredentials, type WaOutbound } from './whatsapp.client';
import { getIntegration, logIntegration, markIntegrationError } from '../integrations/integrations.service';
import { enqueue, QUEUES } from '../../queue/queues';
import { campaignStop, cancelQueued } from '../campaigns/campaign-hold';
import { BadRequest, NotFound, Unprocessable } from '../../common/errors';
import { toWaId } from '../../common/utils/phone';
import { renderTemplate, customerTemplateVars } from '../../common/utils/template';
import { publishRealtime } from '../../events/realtime';
import { bus } from '../../events/bus';
import { logger } from '../../common/logger';
import { delayJob } from '../../queue/delay-job';
import { dailyContactLimit, pushBackWa, releaseContact, reserveContact, reserveWaSlot, waLimitBackoff, waSendRate } from './wa-limits';

/** Bulk messages = campaigns, workflows and the API. Replies and one-off messages are never held behind them. */
const BULK_SOURCES = ['campaign', 'workflow', 'api'];
/** BullMQ runs jobs without a priority first: replies and one-off messages go before campaign messages. */
export const WA_BULK_PRIORITY = 10;
/** "Slow down" answers from Meta are waited out this many times before the message counts as failed. */
const MAX_LIMIT_DEFERRALS = 30;
/** Waits shorter than this happen inside the job; longer ones put the job back as delayed (frees the worker). */
const MAX_INLINE_WAIT_MS = 2_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type WaJobData = { organizationId: string; messageId: string; slotAt?: number; limitDeferrals?: number };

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
  /** System opt-out confirmation only: allowed to reach a customer who just opted out. */
  optOutConfirmation?: boolean;
}

const preview = (m: WaOutbound) =>
  m.type === 'text' ? m.text : m.type === 'template' ? `[template] ${m.template.name}` : m.type === 'interactive' ? String((m.interactive as { body?: { text?: string } }).body?.text ?? '[interactive]').slice(0, 200) : `[${m.type}] ${m.media.caption ?? ''}`;

/** Statuses a template can be sent in: approved by Meta, or an instant template (no review). */
export const USABLE_STATUSES = ['APPROVED', 'READY'];

/** Validates a template send against the saved template (approved or instant; variable count). Returns the template. */
const validateTemplate = async (orgId: string, m: Extract<WaOutbound, { type: 'template' }>, purpose?: 'marketing' | 'service') => {
  const t = await WhatsAppTemplateModel.findOne({ organizationId: orgId, name: m.template.name, language: m.template.language }).lean();
  if (!t) throw BadRequest(`Template ${m.template.name} (${m.template.language}) is not synced. Sync templates first.`);
  if (!USABLE_STATUSES.includes(t.status)) throw BadRequest(`Template ${m.template.name} is ${t.status}; it can be sent once WhatsApp approves it`);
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
  return t;
};

type TemplateDoc = NonNullable<Awaited<ReturnType<typeof validateTemplate>>>;
type Component = { type: string; text?: string; buttons?: { type: string; text: string; url?: string }[] };

/**
 * An instant template becomes the message it describes: header in bold, body with {{n}} filled in,
 * footer in italics, and quick-reply buttons as real WhatsApp buttons (up to 3).
 */
export const instantTemplateMessage = (t: TemplateDoc, m: Extract<WaOutbound, { type: 'template' }>): WaOutbound => {
  const comps = (t.components ?? []) as Component[];
  const params = (m.template.components as { type: string; parameters?: { type: string; text?: string }[] }[] | undefined)?.find((c) => c.type === 'body')?.parameters ?? [];
  const fill = (text = '') => text.replace(/\{\{(\d+)\}\}/g, (all, n) => params[Number(n) - 1]?.text ?? all);
  const header = comps.find((c) => c.type === 'HEADER')?.text;
  const body = fill(comps.find((c) => c.type === 'BODY')?.text);
  const footer = comps.find((c) => c.type === 'FOOTER')?.text;
  const buttons = comps.find((c) => c.type === 'BUTTONS')?.buttons ?? [];
  const links = buttons.filter((b) => b.type === 'URL' && b.url).map((b) => `${b.text}: ${b.url}`);
  const quick = buttons.filter((b) => b.type === 'QUICK_REPLY').slice(0, 3);
  const mainText = [body, ...links].filter(Boolean).join('\n\n');
  if (quick.length) {
    return { type: 'interactive', interactive: {
      type: 'button',
      ...(header ? { header: { type: 'text', text: header.slice(0, 60) } } : {}),
      body: { text: mainText.slice(0, 1024) },
      ...(footer ? { footer: { text: footer.slice(0, 60) } } : {}),
      action: { buttons: quick.map((b, i) => ({ type: 'reply', reply: { id: `tpl_${i + 1}`, title: b.text.slice(0, 20) } })) },
    } };
  }
  return { type: 'text', text: [header ? `*${header}*` : '', mainText, footer ? `_${footer}_` : ''].filter(Boolean).join('\n\n'), previewUrl: links.length > 0 };
};

/**
 * The text a customer saw for a template message (header, body with {{n}} filled in, footer, buttons), so the AI
 * knows what a customer is answering when they reply to a campaign. Null when the template is not saved here.
 */
export const templateTextFor = async (orgId: string, tpl: { name?: string | null; language?: string | null; components?: unknown } | null | undefined) => {
  if (!tpl?.name) return null;
  const t = await WhatsAppTemplateModel.findOne({ organizationId: orgId, name: tpl.name, ...(tpl.language ? { language: tpl.language } : {}) }).select('components').lean();
  if (!t) return null;
  const comps = (t.components ?? []) as Component[];
  const sent = (tpl.components as { type: string; parameters?: { type: string; text?: string }[] }[] | undefined) ?? [];
  const params = (type: string) => sent.find((c) => c.type === type)?.parameters ?? [];
  const fill = (text: string | undefined, type: string) => (text ?? '').replace(/\{\{(\d+)\}\}/g, (all, n) => params(type)[Number(n) - 1]?.text ?? all);
  const buttons = (comps.find((c) => c.type === 'BUTTONS')?.buttons ?? []).map((b) => b.text).filter(Boolean);
  return [fill(comps.find((c) => c.type === 'HEADER')?.text, 'header'), fill(comps.find((c) => c.type === 'BODY')?.text, 'body'), comps.find((c) => c.type === 'FOOTER')?.text ?? '', buttons.length ? `[Buttons: ${buttons.join(' | ')}]` : '']
    .map((s) => s.trim()).filter(Boolean).join('\n') || null;
};

/** Readable text of an interactive message (buttons/list) stored as JSON: its header, body and choices. */
export const interactiveText = (interactive: unknown) => {
  const i = interactive as { header?: { text?: string }; body?: { text?: string }; footer?: { text?: string }; action?: { buttons?: { reply?: { title?: string } }[]; sections?: { rows?: { title?: string }[] }[]; parameters?: { display_text?: string; url?: string } } } | null | undefined;
  if (!i) return null;
  const cta = i.action?.parameters?.display_text ? `${i.action.parameters.display_text}${i.action.parameters.url ? ` (${i.action.parameters.url})` : ''}` : undefined;
  const choices = [...(i.action?.buttons ?? []).map((b) => b.reply?.title), ...(i.action?.sections ?? []).flatMap((s) => (s.rows ?? []).map((r) => r.title)), cta].filter(Boolean);
  return [i.header?.text, i.body?.text, i.footer?.text, choices.length ? `[Choices: ${choices.join(' | ')}]` : ''].map((s) => (s ?? '').trim()).filter(Boolean).join('\n') || null;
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
  if (m.type === 'interactive') {
    const i = m.interactive as { header?: { type?: string; text?: string }; body?: { text?: string }; footer?: { text?: string } };
    const fill = <T extends { text?: string } | undefined>(part: T): T => (part?.text ? { ...part, text: renderTemplate(part.text, vars) } : part);
    return { ...m, interactive: { ...m.interactive, ...(i.header?.type === 'text' ? { header: fill(i.header) } : {}), ...(i.body ? { body: fill(i.body) } : {}), ...(i.footer ? { footer: fill(i.footer) } : {}) } };
  }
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
  let message = input.personalize !== false ? personalizeMessage(input.message, customerTemplateVars(customer as never)) : input.message;
  let fromInstant = false;
  // Written with the editor's formatting: a real tap button, a picture with caption, or formatted text.
  if (message.type === 'text' && message.format === 'rich') message = composeWhatsApp(message.text).message;
  if (message.type === 'text' && message.text.length > 4096) throw BadRequest('WhatsApp messages can have at most 4,096 characters.');
  if (message.type === 'template') {
    const t = await validateTemplate(orgId, message, input.source === 'campaign' ? purpose : undefined);
    // Instant templates are not known to WhatsApp: send their content as a normal message (24-hour window rules apply).
    if (t.source === 'instant') { message = instantTemplateMessage(t, message); fromInstant = true; }
  }
  const isTemplate = message.type === 'template';
  if (message.type === 'text' && !message.text.trim()) throw BadRequest('Message text is empty');

  const elig = await checkWhatsAppEligibility(orgId, customer, { purpose, isTemplate, allowOptedOut: input.source === 'system' && input.optOutConfirmation === true });
  if (!elig.ok && elig.code === 'TEMPLATE_REQUIRED' && fromInstant) {
    elig.code = 'INSTANT_OUTSIDE_WINDOW';
    elig.reason = 'This is an instant template (no approval). WhatsApp delivers it only to people who messaged your business number in the last 24 hours. Ask them to message you first, or use a template approved by WhatsApp.';
  }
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
    await enqueue(QUEUES.whatsapp, 'send', { organizationId: orgId, messageId: String(created._id) }, { idempotencyKey: `wa-${created._id}`, delay: input.delayMs, ...(BULK_SOURCES.includes(input.source) ? { priority: WA_BULK_PRIORITY } : {}) });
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
export const deliverWhatsAppMessage = async (job: Job<WaJobData>, token?: string) => {
  const msg = await MessageModel.findOne({ _id: job.data.messageId, organizationId: job.data.organizationId });
  if (!msg || msg.status !== 'queued') return { skipped: msg?.status ?? 'missing' };
  const stop = await campaignStop(msg.campaignId);
  if (stop === 'paused') return { held: 'campaign_paused' };
  if (stop === 'cancelled') { await cancelQueued(msg._id); return { cancelled: true }; }
  const customer = await CustomerModel.findById(msg.customerId).select('phone consent fullName lastInboundAt').lean();
  if (!customer?.phone) {
    msg.set({ status: 'failed', error: { code: 'NO_PHONE', message: 'Customer has no phone' }, failedAt: new Date() });
    await msg.save();
    return { failed: 'no phone' };
  }
  // Re-check opt-out at send time (customer may have opted out after queueing).
  // System messages are the opt-in/opt-out confirmations, which must still reach the customer.
  if (customer.consent?.whatsapp?.status === 'opted_out' && msg.source !== 'system') {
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
  const orgId = job.data.organizationId;
  const later = (at: number, patch: Partial<WaJobData> = {}) => delayJob(QUEUES.whatsapp, `wa-${msg._id}`, job, token, at, patch);
  const cfg = integ.config as WaConfig & { dailyLimit?: unknown; sendRatePerSecond?: unknown };
  const isBulk = BULK_SOURCES.includes(String(msg.source));
  // Pace bulk messages per number; each one books its own future slot (replies are not booked behind a campaign).
  if (isBulk && (!job.data.slotAt || job.data.slotAt > Date.now() + 1000)) {
    const wait = await reserveWaSlot(orgId, waSendRate(cfg));
    if (wait > MAX_INLINE_WAIT_MS) return later(Date.now() + wait, { slotAt: Date.now() + wait });
    if (wait > 0) await sleep(wait);
  }
  // Starting a conversation (template to someone who has not written in 24 h) counts toward the number's daily
  // messaging limit; above it the message waits for room in the rolling 24 hours instead of being refused by Meta.
  const startsConversation = msg.type === 'template' && !withinServiceWindow(customer.lastInboundAt);
  if (startsConversation) {
    const { limit, tier } = await dailyContactLimit(orgId, cfg);
    const wait = await reserveContact(orgId, String(msg.customerId), limit);
    if (wait > 0) {
      const at = Date.now() + wait + Math.floor(Math.random() * 10 * 60_000);
      msg.set('interactive', { ...(msg.interactive as object ?? {}), deferredUntil: new Date(at), deferredReason: `Daily WhatsApp limit reached (${tier ?? `${limit}/day`})` });
      msg.markModified('interactive');
      await msg.save();
      logger.info({ orgId, messageId: String(msg._id), until: new Date(at), tier, limit }, 'WhatsApp messaging limit reached: message waits for room');
      return later(at, { slotAt: undefined });
    }
  }
  let sent: Awaited<ReturnType<typeof waClient.sendMessage>>;
  try {
    sent = await waClient.sendMessage(integ.credentials, integ.config, toWaId(customer.phone), toOutbound(msg.toObject()));
  } catch (err) {
    const e = err as WhatsAppApiError;
    if (startsConversation) await releaseContact(orgId, String(msg.customerId));
    // Meta said "slow down": wait it out (slowing the whole number when the limit is per number) without failing.
    const deferrals = job.data.limitDeferrals ?? 0;
    const backoff = waLimitBackoff(e.code, deferrals);
    if (backoff && deferrals < MAX_LIMIT_DEFERRALS) {
      if (backoff.wholeNumber) await pushBackWa(orgId, backoff.ms);
      await logIntegration(orgId, 'whatsapp', 'send', false, e.message, { code: e.code, messageId: String(msg._id), waitMs: backoff.ms });
      logger.info({ orgId, code: e.code, messageId: String(msg._id), waitMs: backoff.ms }, 'WhatsApp asked to slow down: message will be retried');
      return later(Date.now() + backoff.ms + Math.floor(Math.random() * 3_000), { slotAt: undefined, limitDeferrals: deferrals + 1 });
    }
    const final = !e.retryable || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    if (e.authError) await markIntegrationError(job.data.organizationId, 'whatsapp', e.message, 'default', e.code === 190);
    await logIntegration(job.data.organizationId, 'whatsapp', 'send', false, e.message, { code: e.code, messageId: String(msg._id) });
    if (final) {
      const now = new Date();
      msg.set({ status: 'failed', error: { code: String(e.code ?? e.status ?? 'ERROR'), message: explainWaError(e.code, e.message) }, failedAt: now });
      msg.statusHistory.push({ status: 'failed', at: now });
      await msg.save();
      await publishRealtime(job.data.organizationId, 'message.status', { messageId: String(msg._id), conversationId: String(msg.conversationId), status: 'failed' });
      bus.emit('custom.event', { organizationId: job.data.organizationId, name: 'message.status', payload: { messageId: String(msg._id), status: 'failed', campaignId: msg.campaignId ? String(msg.campaignId) : undefined } });
      if (!e.retryable) throw new UnrecoverableError(e.message);
    }
    if (job.data.slotAt) await job.updateData({ ...job.data, slotAt: undefined }).catch(() => undefined);
    throw err;
  }
  const now = new Date();
  msg.set({ status: 'sent', providerMessageId: sent.messages?.[0]?.id, sentAt: now, error: undefined });
  msg.statusHistory.push({ status: 'sent', at: now });
  await saveSent(msg);
  await afterSend(String(msg._id), async () => {
    await CustomerModel.updateOne({ _id: msg.customerId }, { lastContactedAt: now, lastActivityAt: now });
    await logActivity({ organizationId: job.data.organizationId, customerId: String(msg.customerId), type: 'whatsapp_sent', title: msg.type === 'template' ? `WhatsApp template sent: ${msg.template?.name}` : 'WhatsApp message sent', body: msg.body?.slice(0, 500), actorId: msg.sentBy ? String(msg.sentBy) : undefined, refType: 'message', refId: String(msg._id) });
    await publishRealtime(job.data.organizationId, 'message.status', { messageId: String(msg._id), conversationId: String(msg.conversationId), status: 'sent' });
    bus.emit('custom.event', { organizationId: job.data.organizationId, name: 'message.status', payload: { messageId: String(msg._id), status: 'sent', campaignId: msg.campaignId ? String(msg.campaignId) : undefined } });
    if (msg.source === 'agent') bus.emit('message.agent_sent', { organizationId: orgId, conversationId: String(msg.conversationId), messageId: String(msg._id), channel: 'whatsapp' });
  });
  return { providerMessageId: sent.messages?.[0]?.id };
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
      { providerId: t.id, category: t.category, status: t.status, components: t.components, rejectedReason: t.rejected_reason, qualityScore: t.quality_score?.score, bodyVariableCount: vars, lastSyncedAt: now, source: 'meta' },
      { upsert: true },
    );
  }
  await WhatsAppTemplateModel.deleteMany({ organizationId: orgId, source: { $ne: 'instant' }, lastSyncedAt: { $lt: now } });
  await logIntegration(orgId, 'whatsapp', 'templates.sync', true, `${remote.length} templates`);
  return { synced: remote.length };
};

export type TemplateMode = 'instant' | 'meta';
export interface TemplateInput { mode?: TemplateMode; name: string; language: string; category: string; bodyText: string; headerText?: string; footerText?: string; buttons?: { type: 'QUICK_REPLY' | 'URL'; text: string; url?: string }[]; examples?: string[] }

/** Meta's component list for a template. Meta needs an example for every {{n}} variable; instant templates do not. */
const templateComponents = (input: Omit<TemplateInput, 'name' | 'language' | 'category'>, needExamples = true) => {
  const components: Record<string, unknown>[] = [];
  if (input.headerText) components.push({ type: 'HEADER', format: 'TEXT', text: input.headerText });
  const varCount = new Set(input.bodyText.match(/\{\{\d+\}\}/g) ?? []).size;
  if (needExamples && varCount && (input.examples?.length ?? 0) < varCount) throw BadRequest(`Provide ${varCount} example value(s) for the body variables`);
  components.push({ type: 'BODY', text: input.bodyText, ...(varCount && input.examples?.length ? { example: { body_text: [input.examples!.slice(0, varCount)] } } : {}) });
  if (input.footerText) components.push({ type: 'FOOTER', text: input.footerText });
  if (input.buttons?.length) components.push({ type: 'BUTTONS', buttons: input.buttons.map((b) => (b.type === 'URL' ? { type: 'URL', text: b.text, url: b.url } : { type: 'QUICK_REPLY', text: b.text })) });
  return { components, varCount };
};

/** Saves an instant template: no review, ready to send at once (as a normal message, inside the 24-hour window). */
const createInstantTemplate = async (orgId: string, input: TemplateInput, userId?: string) => {
  const { components, varCount } = templateComponents(input, false);
  if (await WhatsAppTemplateModel.exists({ organizationId: orgId, name: input.name, language: input.language })) throw BadRequest(`A template named ${input.name} (${input.language}) already exists. Pick another name.`);
  const doc = await WhatsAppTemplateModel.create({ organizationId: orgId, name: input.name, language: input.language, category: input.category as 'UTILITY', source: 'instant', status: 'READY', components, bodyVariableCount: varCount, createdBy: userId });
  return { id: String(doc._id), status: 'READY', category: input.category };
};

/**
 * Creates a template. mode 'instant' (no review, ready now) is saved here only; mode 'meta' (the default)
 * goes to WhatsApp, whose review this app cannot skip. Its status updates on its own when Meta decides.
 */
export const createTemplate = async (orgId: string, input: TemplateInput, userId?: string) => {
  if (input.mode === 'instant') return createInstantTemplate(orgId, input, userId);
  const integ = await getIntegration<WaCredentials, WaConfig>(orgId, 'whatsapp');
  const { components, varCount } = templateComponents(input);
  const res = await waClient.createTemplate(integ.credentials, integ.config, { name: input.name, language: input.language, category: input.category, components });
  await WhatsAppTemplateModel.updateOne(
    { organizationId: orgId, name: input.name, language: input.language },
    { $set: { providerId: res.id, source: 'meta', category: res.category ?? input.category, status: res.status ?? 'PENDING', components, bodyVariableCount: varCount, lastSyncedAt: new Date() }, $setOnInsert: { createdBy: userId } },
    { upsert: true },
  );
  await logIntegration(orgId, 'whatsapp', 'templates.create', true, input.name);
  return res;
};

/**
 * Sends an instant template to WhatsApp for review, keeping its name and content. Once approved it reaches anyone,
 * any time (not only people who wrote in the last 24 hours). Until then it shows as Pending.
 */
export const submitInstantTemplate = async (orgId: string, id: string, examples?: string[]) => {
  const t = await WhatsAppTemplateModel.findOne({ _id: id, organizationId: orgId }).lean();
  if (!t) throw NotFound('WhatsApp template');
  if (t.source !== 'instant') throw BadRequest('This template is already with WhatsApp.');
  const integ = await getIntegration<WaCredentials, WaConfig>(orgId, 'whatsapp');
  const comps = (t.components ?? []) as { type: string; text?: string; example?: unknown }[];
  const body = comps.find((c) => c.type === 'BODY');
  const vars = t.bodyVariableCount ?? 0;
  if (vars && (examples?.length ?? 0) < vars) throw BadRequest(`WhatsApp's reviewers need an example for each of the ${vars} variable(s), like a real name. Add ${vars} example value(s).`);
  const components = comps.map((c) => (c === body && vars ? { ...c, example: { body_text: [examples!.slice(0, vars)] } } : c));
  const res = await waClient.createTemplate(integ.credentials, integ.config, { name: t.name, language: t.language, category: t.category, components });
  const doc = await WhatsAppTemplateModel.findOneAndUpdate(
    { _id: id, organizationId: orgId },
    { $set: { source: 'meta', providerId: res.id, status: res.status ?? 'PENDING', category: res.category ?? t.category, components, lastSyncedAt: new Date() } },
    { returnDocument: 'after' },
  ).lean();
  await logIntegration(orgId, 'whatsapp', 'templates.submit', true, t.name);
  return doc;
};

/** Statuses Meta lets you edit. Approved templates can be edited once a day and 10 times a month (Meta's limit). */
const EDITABLE = ['APPROVED', 'REJECTED', 'PAUSED'];

export const getTemplate = async (orgId: string, id: string) => {
  const t = await WhatsAppTemplateModel.findOne({ _id: id, organizationId: orgId }).lean();
  if (!t) throw NotFound('WhatsApp template');
  return t;
};

/** Changes a template's text and buttons. Meta reviews the change; until then the old version keeps sending. */
export const updateTemplate = async (orgId: string, id: string, input: Omit<TemplateInput, 'name' | 'language' | 'category'> & { category?: string }, userId?: string) => {
  const t = await getTemplate(orgId, id);
  if (t.source === 'instant') {
    // No review: the change is live at once, any number of times.
    const { components, varCount } = templateComponents(input, false);
    return WhatsAppTemplateModel.findOneAndUpdate(
      { _id: id, organizationId: orgId },
      { $set: { components, bodyVariableCount: varCount, updatedBy: userId, ...(input.category ? { category: input.category } : {}) } },
      { returnDocument: 'after' },
    ).lean();
  }
  if (!t.providerId) throw BadRequest('This template has not reached Meta yet. Press "Sync from Meta" and try again.');
  if (!EDITABLE.includes(String(t.status).toUpperCase())) throw BadRequest(`Meta does not allow editing a template while it is ${String(t.status).toLowerCase()}. Wait for the review to finish.`);
  const integ = await getIntegration<WaCredentials, WaConfig>(orgId, 'whatsapp');
  const { components, varCount } = templateComponents(input);
  // Meta only allows changing the category of a template that is not approved.
  await waClient.editTemplate(integ.credentials, t.providerId, { components, ...(input.category && input.category !== t.category && t.status !== 'APPROVED' ? { category: input.category } : {}) });
  const doc = await WhatsAppTemplateModel.findOneAndUpdate(
    { _id: id, organizationId: orgId },
    { $set: { components, bodyVariableCount: varCount, status: 'PENDING', rejectedReason: undefined, updatedBy: userId, lastSyncedAt: new Date(), ...(input.category && t.status !== 'APPROVED' ? { category: input.category } : {}) } },
    { returnDocument: 'after' },
  ).lean();
  await logIntegration(orgId, 'whatsapp', 'templates.edit', true, t.name);
  return doc;
};

export interface TemplateDeleteResult { deleted: true; removedFromWhatsApp: boolean; warning?: string }

/** Meta answers "does not exist" when the template was already removed in WhatsApp Manager: that counts as removed. */
const alreadyGoneOnMeta = (e: WhatsAppApiError) => e.status === 404 || /does not exist|not found|cannot be found|unknown template/i.test(e.message);

/**
 * Deletes one template (this language only). It always leaves this app, with no approval step.
 * Removing it from the WhatsApp Business Account is best effort: if WhatsApp is not connected, the
 * token is rejected or Meta fails, the template is still deleted here and the answer says what to do in Meta.
 */
export const deleteTemplate = async (orgId: string, id: string): Promise<TemplateDeleteResult> => {
  const t = await getTemplate(orgId, id);
  if (t.source === 'instant') {
    await WhatsAppTemplateModel.deleteOne({ _id: id, organizationId: orgId });
    return { deleted: true, removedFromWhatsApp: true };
  }
  let removedFromWhatsApp = !t.providerId; // a draft that never reached Meta has nothing to remove there
  let warning: string | undefined;
  const integ = await getIntegration<WaCredentials, WaConfig>(orgId, 'whatsapp', 'default', { allowError: true }).catch(() => null);
  if (!integ) {
    if (t.providerId) warning = 'WhatsApp is not connected, so the template was only removed from this app. Delete it in WhatsApp Manager too if you no longer need it.';
  } else {
    try {
      await waClient.deleteTemplate(integ.credentials, integ.config, t.name, t.providerId ?? undefined);
      removedFromWhatsApp = true;
    } catch (e) {
      if (!(e instanceof WhatsAppApiError)) throw e;
      if (alreadyGoneOnMeta(e)) removedFromWhatsApp = true;
      else {
        if (e.authError) await markIntegrationError(orgId, 'whatsapp', e.message);
        warning = e.authError
          ? 'Removed from this app. WhatsApp rejected the access token, so it may still be listed in WhatsApp Manager: update the token on the Connections page, or delete it there.'
          : `Removed from this app. WhatsApp could not delete it (${e.message}), so it may still be listed in WhatsApp Manager.`;
      }
    }
  }
  await WhatsAppTemplateModel.deleteOne({ _id: id, organizationId: orgId });
  if (!t.providerId) await WhatsAppTemplateModel.deleteMany({ organizationId: orgId, name: t.name });
  await logIntegration(orgId, 'whatsapp', 'templates.delete', removedFromWhatsApp, warning ? `${t.name}: ${warning}` : t.name);
  return { deleted: true, removedFromWhatsApp, ...(warning ? { warning } : {}) };
};

/** Meta's template review events (webhook field message_template_status_update). */
export const applyTemplateStatus = async (organizationId: string, v: { event?: string; message_template_id?: string | number; reason?: string | null }) => {
  if (!v.message_template_id || !v.event) return false;
  const status = String(v.event).toUpperCase();
  const r = await WhatsAppTemplateModel.updateOne(
    { organizationId, providerId: String(v.message_template_id) },
    { $set: { status, rejectedReason: status === 'REJECTED' && v.reason && v.reason !== 'NONE' ? v.reason : undefined, lastSyncedAt: new Date() } },
  );
  return r.matchedCount > 0;
};

/** Re-checks templates still waiting for Meta, so "Pending" changes on its own even without webhooks. */
export const refreshPendingTemplates = async () => {
  const orgIds = await WhatsAppTemplateModel.distinct('organizationId', { source: { $ne: 'instant' }, status: { $in: ['PENDING', 'IN_APPEAL'] } });
  let checked = 0;
  for (const orgId of orgIds) {
    try { await syncTemplates(String(orgId)); checked++; } catch { /* not connected or token rejected: shown on the Connections page */ }
  }
  return { checked };
};

export const conversationForMessage = (id: string) => ConversationModel.findById(id).lean();

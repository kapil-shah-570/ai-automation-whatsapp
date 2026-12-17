import crypto from 'node:crypto';
import { UnrecoverableError, type Job } from 'bullmq';
import { env } from '../../config/env';
import { MessageModel } from '../conversations/message.model';
import { getOrCreateConversation, touchConversation } from '../conversations/conversations.service';
import { checkEmailEligibility, type Purpose } from '../conversations/eligibility';
import { CustomerModel } from '../customers/customer.model';
import { logActivity } from '../customers/activity.service';
import { getIntegration, logIntegration, markIntegrationError } from '../integrations/integrations.service';
import { IntegrationModel } from '../integrations/integration.model';
import { isSuppressed } from '../suppressions/suppression.model';
import { EMAIL_PROVIDERS, EMAIL_SENDERS, EmailProviderError } from './email.providers';
import { mailboxSend } from './mailbox.provider';
import { enqueue, QUEUES } from '../../queue/queues';
import { BadRequest, IntegrationNotConfigured, NotFound, Unprocessable } from '../../common/errors';
import { customerTemplateVars, renderTemplate } from '../../common/utils/template';
import { publishRealtime } from '../../events/realtime';
import { redis } from '../../database/redis';
import { dailyCapFor } from './deliverability';
import { heldByCampaign } from '../campaigns/campaign-hold';
import { logger } from '../../common/logger';

/** Signed, non-expiring unsubscribe token: base64url(org.customer).hmac */
export const unsubscribeToken = (orgId: string, customerId: string) => {
  const payload = Buffer.from(`${orgId}.${customerId}`).toString('base64url');
  const sig = crypto.createHmac('sha256', env.JWT_REFRESH_SECRET).update(`unsub:${payload}`).digest('base64url').slice(0, 32);
  return `${payload}.${sig}`;
};
export const verifyUnsubscribeToken = (token: string) => {
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', env.JWT_REFRESH_SECRET).update(`unsub:${payload}`).digest('base64url').slice(0, 32);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const [orgId, customerId] = Buffer.from(payload, 'base64url').toString().split('.');
  return /^[a-f0-9]{24}$/.test(orgId ?? '') && /^[a-f0-9]{24}$/.test(customerId ?? '') ? { orgId: orgId!, customerId: customerId! } : null;
};
export const unsubscribeUrl = (orgId: string, customerId: string) => `${env.API_PUBLIC_URL}/api/v1/public/unsubscribe?token=${unsubscribeToken(orgId, customerId)}`;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const htmlToText = (html: string) => html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h\d|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

/** Picks the requested sender account, or the first connected email integration. */
export const resolveEmailAccount = async (orgId: string, provider?: string, accountKey?: string) => {
  const filter: Record<string, unknown> = { organizationId: orgId, provider: provider ? provider : { $in: EMAIL_PROVIDERS }, status: 'connected' };
  if (accountKey) filter.accountKey = accountKey;
  const doc = await IntegrationModel.findOne(filter).sort({ createdAt: 1 }).lean();
  if (!doc) {
    const brokenFilter: Record<string, unknown> = { ...filter }; delete brokenFilter.status;
    const broken = await IntegrationModel.find(brokenFilter).select('provider lastError').lean();
    throw IntegrationNotConfigured('Email', { providers: EMAIL_PROVIDERS }, broken.length
      ? `No working email sender. ${broken.map((b) => `${b.provider}: ${b.lastError ?? 'not working'}`).join(' · ')}. Fix it on the Connections page.`
      : 'No email sender is connected yet. Connect one on the Connections page.');
  }
  return { provider: doc.provider, accountKey: doc.accountKey };
};

export interface SendEmailInput {
  organizationId: string; customerId: string; subject: string; html: string; text?: string;
  source: 'agent' | 'ai' | 'campaign' | 'workflow' | 'system' | 'api'; purpose?: Purpose;
  provider?: string; accountKey?: string; sentBy?: string; campaignId?: string; workflowRunId?: string; idempotencyKey?: string;
  throwIfBlocked?: boolean; delayMs?: number;
  /** Threading headers for replies (In-Reply-To / References). */
  headers?: Record<string, string>;
}

export const queueEmail = async (input: SendEmailInput) => {
  const orgId = input.organizationId;
  if (input.idempotencyKey) {
    const existing = await MessageModel.findOne({ organizationId: orgId, idempotencyKey: input.idempotencyKey }).lean();
    if (existing) return { message: existing, duplicate: true };
  }
  const customer = await CustomerModel.findOne({ _id: input.customerId, organizationId: orgId }).lean({ flattenMaps: true });
  if (!customer) throw NotFound('Customer');
  if (!input.subject.trim() || !input.html.trim()) throw BadRequest('Subject and body are required');
  const purpose = input.purpose ?? (['campaign', 'workflow'].includes(input.source) ? 'marketing' : 'service');
  let elig = await checkEmailEligibility(orgId, customer, { purpose });
  if (elig.ok && (await isSuppressed(orgId, 'email', customer.email))) elig = { ok: false, code: 'SUPPRESSED', reason: 'Address is on the suppression list' };
  if (!elig.ok && input.throwIfBlocked) throw Unprocessable(elig.reason!, { code: elig.code });
  const account = await resolveEmailAccount(orgId, input.provider, input.accountKey);
  const vars = { ...customerTemplateVars(customer as never), unsubscribeUrl: unsubscribeUrl(orgId, input.customerId) };
  const subject = renderTemplate(input.subject, vars);
  const html = renderTemplate(input.html, vars);
  const convo = await getOrCreateConversation(orgId, input.customerId, 'email');
  let msg;
  try {
    msg = await new MessageModel({
      organizationId: orgId, conversationId: convo._id, customerId: input.customerId, channel: 'email', direction: 'outbound', type: 'email',
      subject, body: html, status: elig.ok ? 'queued' : 'blocked', statusHistory: [{ status: elig.ok ? 'queued' : 'blocked', at: new Date() }],
      error: elig.ok ? undefined : { code: elig.code, message: elig.reason }, source: input.source, sentBy: input.sentBy, campaignId: input.campaignId,
      workflowRunId: input.workflowRunId, idempotencyKey: input.idempotencyKey,
      interactive: { provider: account.provider, accountKey: account.accountKey, text: input.text ? renderTemplate(input.text, vars) : undefined, purpose, headers: input.headers },
    }).save();
  } catch (err) {
    if ((err as { code?: number }).code === 11000 && input.idempotencyKey) return { message: await MessageModel.findOne({ organizationId: orgId, idempotencyKey: input.idempotencyKey }).lean(), duplicate: true };
    throw err;
  }
  if (elig.ok) {
    await enqueue(QUEUES.email, 'send', { organizationId: orgId, messageId: String(msg._id) }, { idempotencyKey: `email-${msg._id}`, delay: input.delayMs });
    await touchConversation(String(convo._id), { direction: 'outbound', preview: subject });
  }
  return { message: msg.toObject(), duplicate: false, blocked: !elig.ok, reason: elig.reason };
};

const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);
const quotaKey = (orgId: string, provider: string, accountKey: string, day = utcDay()) => `email-quota:${orgId}:${provider}:${accountKey}:${day}`;
/** Bulk emails already sent today (UTC) from one sender account. */
export const sentTodayFrom = async (orgId: string, provider: string, accountKey: string) => Number(await redis().get(quotaKey(orgId, provider, accountKey))) || 0;

/**
 * Reserves one bulk send from the sender's daily cap (set limit, warm-up step or mailbox host limit).
 * Returns 0 to send now, or the ms to wait until tomorrow's allowance when today's is used up.
 */
export const reserveDailyQuota = async (orgId: string, provider: string, accountKey: string, cfg: Record<string, unknown>, now = new Date()) => {
  if ((cfg.warmup === true || cfg.warmup === 'true') && !cfg.warmupStartedAt) {
    const today = utcDay(now);
    // The first bulk send after warm-up is switched on is day 1.
    await IntegrationModel.updateOne({ organizationId: orgId, provider: provider as never, accountKey, 'config.warmupStartedAt': { $in: [null, ''] } }, { $set: { 'config.warmupStartedAt': today } });
    cfg.warmupStartedAt = today;
  }
  const { cap } = dailyCapFor(provider, cfg, now);
  const key = quotaKey(orgId, provider, accountKey, utcDay(now));
  const n = await redis().incr(key);
  if (n === 1) await redis().expire(key, 3 * 86400);
  if (cap === null || n <= cap) return 0;
  await redis().decr(key);
  const tomorrow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  // Spread the held-back emails over the first hours of the new day instead of releasing them all at midnight.
  return tomorrow - now.getTime() + Math.floor(Math.random() * 4 * 3_600_000);
};

export const deliverEmail = async (job: Job<{ organizationId: string; messageId: string }>) => {
  const msg = await MessageModel.findOne({ _id: job.data.messageId, organizationId: job.data.organizationId });
  if (!msg || msg.status !== 'queued') return { skipped: msg?.status ?? 'missing' };
  if (await heldByCampaign(msg.campaignId)) return { held: 'campaign_paused' };
  const orgId = job.data.organizationId;
  const customer = await CustomerModel.findById(msg.customerId).select('email consent').lean();
  if (!customer?.email || customer.consent?.email?.status === 'opted_out' || (await isSuppressed(orgId, 'email', customer.email))) {
    msg.set({ status: 'blocked', error: { code: 'OPTED_OUT', message: 'Recipient unsubscribed or suppressed before delivery' } });
    msg.statusHistory.push({ status: 'blocked', at: new Date() });
    await msg.save();
    return { blocked: true };
  }
  const meta = (msg.interactive ?? {}) as { provider: string; accountKey: string; text?: string; purpose?: string; headers?: Record<string, string> };
  let integ;
  try { integ = await getIntegration(orgId, meta.provider as never, meta.accountKey); } catch (err) {
    msg.set({ status: 'failed', error: { code: 'NOT_CONFIGURED', message: (err as Error).message }, failedAt: new Date() });
    await msg.save();
    throw new UnrecoverableError('Email integration not configured');
  }
  const cfg = integ.config as { fromEmail?: string; address?: string; fromName?: string; replyTo?: string };
  const fromEmail = (cfg.fromEmail ?? cfg.address)!;
  const isThreadReply = !!meta.headers?.['In-Reply-To'];
  const unsub = unsubscribeUrl(orgId, String(msg.customerId));
  const isMarketing = meta.purpose === 'marketing';
  // Daily cap / warm-up applies to bulk mail only; a reply to a customer is never held back.
  const isBulk = !isThreadReply && ['campaign', 'workflow', 'api'].includes(String(msg.source));
  if (isBulk) {
    const waitMs = await reserveDailyQuota(orgId, meta.provider, meta.accountKey, integ.config as Record<string, unknown>);
    if (waitMs > 0) {
      const until = new Date(Date.now() + waitMs);
      msg.set('interactive.deferredUntil', until);
      msg.markModified('interactive');
      await msg.save();
      await enqueue(QUEUES.email, 'send', job.data, { idempotencyKey: `email-${msg._id}-d${until.toISOString().slice(0, 10)}`, delay: waitMs });
      logger.info({ orgId, messageId: String(msg._id), until }, 'Daily sending limit reached: email held until tomorrow');
      return { deferredUntil: until };
    }
  }
  const html = isMarketing && !msg.body!.includes(unsub) ? `${msg.body}<p style="font-size:12px;color:#888;margin-top:24px">You received this because you subscribed. <a href="${escapeHtml(unsub)}">Unsubscribe</a></p>` : msg.body!;
  try {
    const send = meta.provider === 'mailbox' ? (mailboxSend as never as (typeof EMAIL_SENDERS)[string]) : EMAIL_SENDERS[meta.provider]!;
    // Replies inside a customer's own thread are conversational, not bulk mail: no List-Unsubscribe headers there.
    const listHeaders: Record<string, string> = isThreadReply ? {} : { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
    const res = await send(integ.credentials, cfg as Record<string, string>, {
      from: cfg.fromName ? `"${cfg.fromName.replace(/"/g, '')}" <${fromEmail}>` : fromEmail, to: customer.email, subject: msg.subject ?? '', html,
      text: meta.text ?? htmlToText(html), replyTo: cfg.replyTo || undefined,
      headers: { ...listHeaders, ...(meta.headers ?? {}), 'X-ABA-Message-Id': String(msg._id) },
    });
    const now = new Date();
    msg.set({ status: 'sent', providerMessageId: res.providerMessageId ? `${meta.provider}:${res.providerMessageId}` : undefined, sentAt: now });
    msg.statusHistory.push({ status: 'sent', at: now });
    await msg.save();
    await CustomerModel.updateOne({ _id: msg.customerId }, { lastContactedAt: now, lastActivityAt: now });
    await logActivity({ organizationId: orgId, customerId: String(msg.customerId), type: 'email_sent', title: `Email sent: ${msg.subject}`, refType: 'message', refId: String(msg._id), actorId: msg.sentBy ? String(msg.sentBy) : undefined });
    await publishRealtime(orgId, 'message.status', { messageId: String(msg._id), status: 'sent' });
    return { providerMessageId: res.providerMessageId };
  } catch (err) {
    const e = err instanceof EmailProviderError ? err : new EmailProviderError((err as Error).message, true);
    if (e.authError) await markIntegrationError(orgId, meta.provider as never, e.message, meta.accountKey);
    await logIntegration(orgId, meta.provider, 'send', false, e.message, { messageId: String(msg._id) });
    const final = !e.retryable || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    if (final) {
      msg.set({ status: 'failed', error: { code: 'PROVIDER', message: e.message }, failedAt: new Date() });
      msg.statusHistory.push({ status: 'failed', at: new Date() });
      await msg.save();
      if (!e.retryable) throw new UnrecoverableError(e.message);
    }
    throw e;
  }
};

import crypto from 'node:crypto';
import { UnrecoverableError, type Job } from 'bullmq';
import { env } from '../../../config/env';
import { MessageModel } from '../../conversations/message.model';
import { afterSend, saveSent } from '../../conversations/after-send';
import { getOrCreateConversation, touchConversation } from '../../conversations/conversations.service';
import { checkEmailEligibility, type Purpose } from '../../conversations/eligibility';
import { CustomerModel } from '../../customers/customer.model';
import { logActivity } from '../../customers/activity.service';
import { getIntegration, logIntegration, markIntegrationError } from '../../integrations/integrations.service';
import { IntegrationModel } from '../../integrations/integration.model';
import { isSuppressed, suppress } from '../../suppressions/suppression.model';
import { resolveEmailAccount } from './sender';
import { EMAIL_SENDERS, EmailProviderError } from '../providers/email.providers';
import { mailboxSend } from '../providers/mailbox';
import { enqueue, QUEUES } from '../../../queue/queues';
import { delayJob as delayJobIn } from '../../../queue/delay-job';
import { BadRequest, NotFound, Unprocessable } from '../../../common/errors';
import { customerTemplateVars, escapeHtml, renderTemplate } from '../../../common/utils/template';
import { publishRealtime } from '../../../events/realtime';
import { redis } from '../../../database/redis';
import { dailyCapFor } from './deliverability';
import { campaignStop, cancelQueued } from '../../campaigns/campaign-hold';
import { logger } from '../../../common/logger';
import { bus } from '../../../events/bus';
import { isBadRecipient } from '../health/email-check';
import { checkContact, markBad } from '../health/contact-check.service';
import { withOpenPicture } from '../health/open-tracking';
import { withFooter } from '../footer/email-footer.service';
import { pushBackSender, reserveSendSlot, sendRateFor } from './send-rate';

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

export const htmlToText = (html: string) => html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h\d|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

export { resolveEmailAccount } from './sender';

export interface SendEmailInput {
  organizationId: string; customerId: string; subject: string; html: string; text?: string;
  source: 'agent' | 'ai' | 'campaign' | 'workflow' | 'system' | 'api'; purpose?: Purpose;
  provider?: string; accountKey?: string; sentBy?: string; campaignId?: string; workflowRunId?: string; idempotencyKey?: string;
  throwIfBlocked?: boolean; delayMs?: number;
  /** Also leave out addresses that look risky (typing mistakes, full mailboxes…). */
  skipRisky?: boolean;
  /** Threading headers for replies (In-Reply-To / References). */
  headers?: Record<string, string>;
}

/** Bulk mail = campaigns, workflows and the API. Everything else (replies, tests, one-off sends) is personal. */
const BULK_SOURCES = ['campaign', 'workflow', 'api'];
/**
 * BullMQ runs jobs without a priority before prioritized ones. Bulk mail gets a priority so a one-off email or a
 * reply never waits behind thousands of campaign emails ("my email didn't go out" while a campaign was running).
 */
export const BULK_PRIORITY = 10;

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
  if (elig.ok) {
    // Bulk mail to someone whose address was never checked: look first, a wrong address harms the sender's name.
    const check = customer.emailCheck?.status ? customer.emailCheck : BULK_SOURCES.includes(input.source) ? await checkContact(orgId, input.customerId) : undefined;
    if (check?.status === 'bad') elig = { ok: false, code: 'BAD_EMAIL', reason: `This email address does not work: ${check.reason ?? ''}` };
    else if (check?.status === 'risky' && input.skipRisky) elig = { ok: false, code: 'RISKY_EMAIL', reason: `Skipped, risky email address: ${check.reason ?? ''}` };
  }
  if (!elig.ok && input.throwIfBlocked) throw Unprocessable(elig.reason!, { code: elig.code });
  const account = await resolveEmailAccount(orgId, input.provider, input.accountKey);
  const vars = { ...customerTemplateVars(customer as never), unsubscribeUrl: unsubscribeUrl(orgId, input.customerId) };
  const subject = renderTemplate(input.subject, vars);
  const html = renderTemplate(input.html, vars, escapeHtml);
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
    await enqueue(QUEUES.email, 'send', { organizationId: orgId, messageId: String(msg._id) }, { idempotencyKey: `email-${msg._id}`, delay: input.delayMs, ...(BULK_SOURCES.includes(input.source) ? { priority: BULK_PRIORITY } : {}) });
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
/** Gives back a reserved daily send when the email did not go out after all. */
const releaseDailyQuota = async (orgId: string, provider: string, accountKey: string) => {
  const n = await redis().decr(quotaKey(orgId, provider, accountKey));
  if (n < 0) await redis().set(quotaKey(orgId, provider, accountKey), '0', 'KEEPTTL');
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Waits shorter than this happen inside the job; longer ones put the job back as delayed (frees the worker). */
const MAX_INLINE_WAIT_MS = 2_000;
/** "Slow down" answers from a provider are waited out this many times before the email counts as failed. */
const MAX_RATE_DEFERRALS = 30;
const inMs = (ms: number) => Date.now() + ms;

/**
 * Headers for one outgoing email. Date and a unique Message-ID are added by the provider / mail composer at the
 * moment of sending (verified in tests); these are the ones the app decides:
 * - List-Unsubscribe only on bulk/marketing mail. Gmail reads it as "this is a newsletter" and files the email
 *   under Promotions/Updates, so one-to-one emails (agent emails, tests, AI replies) must not carry it, or they
 *   only show up when the recipient searches for them.
 * - X-Entity-Ref-ID, unique per email, on every new (non-reply) email: stops Gmail from folding a new email into an
 *   older conversation that happens to have the same subject.
 * - In-Reply-To / References only on real replies (passed in threadHeaders).
 */
export const outgoingHeaders = (o: { messageId: string; unsubscribeUrl: string; bulk: boolean; threadHeaders?: Record<string, string> }) => {
  const isReply = !!o.threadHeaders?.['In-Reply-To'];
  return {
    ...(o.bulk && !isReply ? { 'List-Unsubscribe': `<${o.unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {}),
    ...(isReply ? {} : { 'X-Entity-Ref-ID': o.messageId }),
    ...(o.threadHeaders ?? {}),
    'X-ABA-Message-Id': o.messageId,
  } as Record<string, string>;
};

type SendJobData = { organizationId: string; messageId: string; slotAt?: number; rateDeferrals?: number };

const delayJob = (job: Job<SendJobData>, token: string | undefined, at: number, patch: Partial<SendJobData> = {}) =>
  delayJobIn(QUEUES.email, `email-${job.data.messageId}`, job, token, at, patch);

/** An email from a business with no footer of its own; marketing mail without an unsubscribe link gets one. */
const withoutFooter = (body: string, text: string | undefined, unsub?: string) => {
  const html = unsub && !body.includes(unsub) ? `${body}<p style="font-size:12px;color:#888;margin-top:24px">You received this because you subscribed. <a href="${escapeHtml(unsub)}">Unsubscribe</a></p>` : body;
  return { html, text: text ?? htmlToText(html) };
};

export const deliverEmail = async (job: Job<SendJobData>, token?: string) => {
  const msg = await MessageModel.findOne({ _id: job.data.messageId, organizationId: job.data.organizationId });
  if (!msg || msg.status !== 'queued') return { skipped: msg?.status ?? 'missing' };
  const stop = await campaignStop(msg.campaignId);
  if (stop === 'paused') return { held: 'campaign_paused' };
  if (stop === 'cancelled') { await cancelQueued(msg._id); return { cancelled: true }; }
  const orgId = job.data.organizationId;
  const customer = await CustomerModel.findById(msg.customerId).select('email consent emailCheck').lean();
  if (!customer?.email || customer.consent?.email?.status === 'opted_out' || (await isSuppressed(orgId, 'email', customer.email))) {
    msg.set({ status: 'blocked', error: { code: 'OPTED_OUT', message: 'Recipient unsubscribed or suppressed before delivery' } });
    msg.statusHistory.push({ status: 'blocked', at: new Date() });
    await msg.save();
    return { blocked: true };
  }
  // Found out while it was waiting in the line.
  if (customer.emailCheck?.status === 'bad') {
    msg.set({ status: 'blocked', error: { code: 'BAD_EMAIL', message: `This email address does not work: ${customer.emailCheck.reason ?? ''}` } });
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
  const isBulk = !isThreadReply && BULK_SOURCES.includes(String(msg.source));

  // The business's own footer. Without one the email is sent as written (marketing still gets an unsubscribe line).
  const plain = msg.body!;
  const mail = (await withFooter(orgId, { html: plain, text: meta.text ?? htmlToText(plain) }, { marketing: isMarketing, unsubscribeUrl: unsub, reply: isThreadReply }))
    ?? withoutFooter(plain, meta.text, isMarketing ? unsub : undefined);

  if (isBulk) mail.html = await withOpenPicture(orgId, String(msg._id), mail.html);

  // Pace bulk mail to what this sender's provider accepts. Each email books its own future slot, so many waiting
  // emails leave one after another instead of all retrying at the same moment. Replies and one-off emails are not
  // booked behind a campaign: they go now (a rare "slow down" answer is waited out below).
  if (isBulk && (!job.data.slotAt || job.data.slotAt > Date.now() + 1000)) {
    const wait = await reserveSendSlot(orgId, meta.provider, meta.accountKey, sendRateFor(meta.provider, integ.config as Record<string, unknown>));
    if (wait > MAX_INLINE_WAIT_MS) return delayJob(job, token, inMs(wait), { slotAt: inMs(wait) });
    if (wait > 0) await sleep(wait);
  }

  if (isBulk) {
    const waitMs = await reserveDailyQuota(orgId, meta.provider, meta.accountKey, integ.config as Record<string, unknown>);
    if (waitMs > 0) {
      const until = new Date(Date.now() + waitMs);
      msg.set('interactive.deferredUntil', until);
      msg.markModified('interactive');
      await msg.save();
      await enqueue(QUEUES.email, 'send', { organizationId: orgId, messageId: String(msg._id) }, { idempotencyKey: `email-${msg._id}-d${until.toISOString().slice(0, 10)}`, delay: waitMs, priority: BULK_PRIORITY });
      logger.info({ orgId, messageId: String(msg._id), until }, 'Daily sending limit reached: email held until tomorrow');
      return { deferredUntil: until };
    }
  }
  let sent: { providerMessageId?: string | null };
  try {
    const send = meta.provider === 'mailbox' ? (mailboxSend as never as (typeof EMAIL_SENDERS)[string]) : EMAIL_SENDERS[meta.provider]!;
    sent = await send(integ.credentials, cfg as Record<string, string>, {
      from: cfg.fromName ? `"${cfg.fromName.replace(/"/g, '')}" <${fromEmail}>` : fromEmail, to: customer.email, subject: msg.subject ?? '', html: mail.html,
      text: mail.text, replyTo: cfg.replyTo || undefined,
      headers: outgoingHeaders({ messageId: String(msg._id), unsubscribeUrl: unsub, bulk: isBulk || isMarketing, threadHeaders: meta.headers }),
    });
  } catch (err) {
    const e = err instanceof EmailProviderError ? err : new EmailProviderError((err as Error).message, true);
    if (e.authError) await markIntegrationError(orgId, meta.provider as never, e.message, meta.accountKey);
    await logIntegration(orgId, meta.provider, 'send', false, e.message, { messageId: String(msg._id) });
    if (isBulk) await releaseDailyQuota(orgId, meta.provider, meta.accountKey);

    // The provider's daily/monthly allowance is used up: hold this sender's emails until tomorrow instead of failing them.
    if (e.limit.quotaExceeded) {
      const now = new Date();
      const at = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) + Math.floor(Math.random() * 2 * 3_600_000);
      await pushBackSender(orgId, meta.provider, meta.accountKey, at - now.getTime());
      msg.set('interactive.deferredUntil', new Date(at));
      msg.markModified('interactive');
      await msg.save();
      logger.warn({ orgId, provider: meta.provider, messageId: String(msg._id), until: new Date(at) }, 'Provider sending quota used up: email held until tomorrow');
      return delayJob(job, token, at, { slotAt: undefined });
    }
    // "Too many, slow down": wait (as long as the provider asked, else 30 s doubling up to 10 min) and slow the whole sender down.
    const deferrals = job.data.rateDeferrals ?? 0;
    if (e.limit.rateLimited && deferrals < MAX_RATE_DEFERRALS) {
      const backoff = e.limit.retryAfterMs ?? Math.min(10 * 60_000, 30_000 * 2 ** Math.min(deferrals, 5));
      await pushBackSender(orgId, meta.provider, meta.accountKey, backoff);
      logger.info({ orgId, provider: meta.provider, messageId: String(msg._id), backoffMs: backoff }, 'Provider asked to slow down: email will be retried');
      return delayJob(job, token, inMs(backoff + Math.floor(Math.random() * 5_000)), { slotAt: undefined, rateDeferrals: deferrals + 1 });
    }
    const final = !e.retryable || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    if (final) {
      // Refused at once because the person does not exist: the same as an email that came back.
      const bad = !e.authError && isBadRecipient(e.message);
      if (bad) {
        await suppress(orgId, 'email', customer.email, 'hard_bounce', e.message);
        await markBad(orgId, customer.email, e.message);
      }
      msg.set({ status: 'failed', error: { code: bad ? 'BOUNCED' : 'PROVIDER', message: e.message }, failedAt: new Date() });
      msg.statusHistory.push({ status: 'failed', at: new Date() });
      await msg.save();
      if (!e.retryable) throw new UnrecoverableError(e.message);
    }
    // A normal retry books a fresh send slot.
    if (job.data.slotAt) await job.updateData({ ...job.data, slotAt: undefined }).catch(() => undefined);
    throw e;
  }
  const now = new Date();
  msg.set({ status: 'sent', providerMessageId: sent.providerMessageId ? `${meta.provider}:${sent.providerMessageId}` : undefined, sentAt: now });
  msg.statusHistory.push({ status: 'sent', at: now });
  await saveSent(msg);
  await afterSend(String(msg._id), async () => {
    await CustomerModel.updateOne({ _id: msg.customerId }, { lastContactedAt: now, lastActivityAt: now });
    await logActivity({ organizationId: orgId, customerId: String(msg.customerId), type: 'email_sent', title: `Email sent: ${msg.subject}`, refType: 'message', refId: String(msg._id), actorId: msg.sentBy ? String(msg.sentBy) : undefined });
    await publishRealtime(orgId, 'message.status', { messageId: String(msg._id), status: 'sent' });
    if (msg.source === 'agent') bus.emit('message.agent_sent', { organizationId: orgId, conversationId: String(msg.conversationId), messageId: String(msg._id), channel: 'email' });
  });
  return { providerMessageId: sent.providerMessageId };
};

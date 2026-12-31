import crypto from 'node:crypto';
import express, { Router } from 'express';
import { asyncHandler as h } from '../../../common/utils/async-handler';
import { logger } from '../../../common/logger';
import { httpJson } from '../../../common/utils/http';
import { IntegrationModel } from '../../integrations/integration.model';
import { getIntegration, logIntegration } from '../../integrations/integrations.service';
import { enqueue, QUEUES } from '../../../queue/queues';
import { MessageModel } from '../../conversations/message.model';
import { CustomerModel } from '../../customers/customer.model';
import { logActivity } from '../../customers/activity.service';
import { setConsent } from '../../customers/customers.service';
import { suppress } from '../../suppressions/suppression.model';
import { checkContact, markArrived, markBad } from '../health/contact-check.service';
import { bus } from '../../../events/bus';
import { publishRealtime } from '../../../events/realtime';
import { redis } from '../../../database/redis';

export type EmailEventKind = 'sent' | 'delivered' | 'opened' | 'clicked' | 'bounced' | 'soft_bounced' | 'complained' | 'delayed'
  /** Came back for good, but the address may be fine (refused as spam, mailbox full): failed, not added to the "never send" list. */
  | 'returned';
/** messageId: our own message id, for signs that do not come from a provider. */
export interface NormalizedEmailEvent { providerMessageId?: string; messageId?: string; kind: EmailEventKind; email?: string; at: string; detail?: string }

// ---------- Resend (Svix signatures) ----------
export const verifySvix = (secret: string, headers: Record<string, string | undefined>, rawBody: string, toleranceSec = 300) => {
  const id = headers['svix-id'];
  const ts = headers['svix-timestamp'];
  const sigHeader = headers['svix-signature'];
  if (!id || !ts || !sigHeader) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > toleranceSec) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = crypto.createHmac('sha256', key).update(`${id}.${ts}.${rawBody}`).digest();
  return sigHeader.split(' ').some((part) => {
    const [ver, sig] = part.split(',');
    if (ver !== 'v1' || !sig) return false;
    const given = Buffer.from(sig, 'base64');
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
};

const RESEND_KINDS: Record<string, EmailEventKind> = {
  'email.sent': 'sent', 'email.delivered': 'delivered', 'email.opened': 'opened', 'email.clicked': 'clicked',
  'email.bounced': 'bounced', 'email.complained': 'complained', 'email.delivery_delayed': 'delayed',
};
export const normalizeResend = (body: { type?: string; created_at?: string; data?: { email_id?: string; to?: string[]; bounce?: { type?: string; message?: string }; click?: { link?: string } } }): NormalizedEmailEvent[] => {
  const kind = RESEND_KINDS[body.type ?? ''];
  if (!kind || !body.data?.email_id) return [];
  const soft = kind === 'bounced' && /transient|soft/i.test(body.data.bounce?.type ?? '');
  return [{ providerMessageId: `resend:${body.data.email_id}`, kind: soft ? 'soft_bounced' : kind, email: body.data.to?.[0], at: body.created_at ?? new Date().toISOString(), detail: body.data.bounce?.message ?? body.data.click?.link }];
};

// ---------- Amazon SES via SNS ----------
const SNS_HOST = /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/;
const certCache = new Map<string, string>();
const fetchCert = async (url: string) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !SNS_HOST.test(u.hostname) || !u.pathname.endsWith('.pem')) throw new Error('Untrusted SNS certificate URL');
  if (!certCache.has(url)) {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`SNS cert fetch failed: ${res.status}`);
    certCache.set(url, await res.text());
  }
  return certCache.get(url)!;
};
export interface SnsMessage { Type: string; MessageId: string; TopicArn: string; Message: string; Timestamp: string; Signature: string; SignatureVersion: string; SigningCertURL: string; Subject?: string; SubscribeURL?: string; Token?: string }
export const snsStringToSign = (m: SnsMessage) => {
  const keys = m.Type === 'Notification' ? ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'] : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'];
  return keys.filter((k) => (m as unknown as Record<string, unknown>)[k] !== undefined).map((k) => `${k}\n${(m as unknown as Record<string, string>)[k]}\n`).join('');
};
export const verifySns = async (m: SnsMessage, getCert: (url: string) => Promise<string> = fetchCert) => {
  if (!m?.Signature || !m.SigningCertURL) return false;
  const cert = await getCert(m.SigningCertURL);
  const algo = m.SignatureVersion === '2' ? 'RSA-SHA256' : 'RSA-SHA1';
  return crypto.createVerify(algo).update(snsStringToSign(m), 'utf8').verify(cert, m.Signature, 'base64');
};

export const normalizeSes = (n: { notificationType?: string; eventType?: string; mail?: { messageId?: string; destination?: string[] }; bounce?: { bounceType?: string; bouncedRecipients?: { emailAddress: string; diagnosticCode?: string }[]; timestamp?: string }; complaint?: { complainedRecipients?: { emailAddress: string }[]; timestamp?: string }; delivery?: { timestamp?: string }; open?: { timestamp?: string }; click?: { timestamp?: string; link?: string } }): NormalizedEmailEvent[] => {
  const type = n.eventType ?? n.notificationType;
  const id = n.mail?.messageId;
  if (!id) return [];
  const pmid = `ses:${id}`;
  switch (type) {
    case 'Bounce': {
      const kind = n.bounce?.bounceType === 'Permanent' ? 'bounced' : 'soft_bounced';
      return (n.bounce?.bouncedRecipients ?? []).map((r) => ({ providerMessageId: pmid, kind, email: r.emailAddress, at: n.bounce?.timestamp ?? new Date().toISOString(), detail: r.diagnosticCode }));
    }
    case 'Complaint': return (n.complaint?.complainedRecipients ?? []).map((r) => ({ providerMessageId: pmid, kind: 'complained' as const, email: r.emailAddress, at: n.complaint?.timestamp ?? new Date().toISOString() }));
    case 'Delivery': return [{ providerMessageId: pmid, kind: 'delivered', email: n.mail?.destination?.[0], at: n.delivery?.timestamp ?? new Date().toISOString() }];
    case 'Open': return [{ providerMessageId: pmid, kind: 'opened', at: n.open?.timestamp ?? new Date().toISOString() }];
    case 'Click': return [{ providerMessageId: pmid, kind: 'clicked', at: n.click?.timestamp ?? new Date().toISOString(), detail: n.click?.link }];
    case 'DeliveryDelay': return [{ providerMessageId: pmid, kind: 'delayed', at: new Date().toISOString() }];
    default: return [];
  }
};

// ---------- Processing (queue job) ----------
const RANK: Record<string, number> = { queued: 0, sent: 1, delivered: 2, read: 3 };
export const processEmailWebhook = async (data: { organizationId: string; provider: string; events: NormalizedEmailEvent[] }) => {
  const orgId = data.organizationId;
  let applied = 0;
  for (const ev of data.events) {
    const msg = await MessageModel.findOne({ organizationId: orgId, ...(ev.messageId ? { _id: ev.messageId } : { providerMessageId: ev.providerMessageId ?? '-' }) });
    if (!msg) continue;
    const at = new Date(ev.at);
    const customerId = String(msg.customerId);
    const customer = await CustomerModel.findById(customerId).select('email').lean();
    const address = ev.email ?? customer?.email ?? undefined;
    let newStatus: string | undefined;
    if (ev.kind === 'delivered') newStatus = 'delivered';
    if (ev.kind === 'opened') newStatus = 'read';
    if (ev.kind === 'bounced' || ev.kind === 'complained') {
      if (address) await suppress(orgId, 'email', address, ev.kind === 'bounced' ? 'hard_bounce' : 'complaint', ev.detail);
      if (ev.kind === 'complained') {
        await setConsent(orgId, undefined, customerId, 'email', 'opted_out', 'complaint', 'Recipient marked the email as spam').catch(() => undefined);
        msg.set('interactive.complained', true); // counted by the campaign spam-rate guard
        msg.markModified('interactive');
      }
    }
    if ((ev.kind === 'bounced' || ev.kind === 'returned') && msg.status !== 'failed') {
      msg.set({ status: 'failed', failedAt: at, error: { code: ev.kind === 'bounced' ? 'BOUNCED' : 'RETURNED', message: ev.detail ?? 'Hard bounce' } });
      msg.statusHistory.push({ status: 'failed', at });
    }
    if (newStatus && (RANK[newStatus] ?? -1) > (RANK[msg.status] ?? -1) && msg.status !== 'failed') {
      msg.status = newStatus as never;
      msg.statusHistory.push({ status: ev.kind === 'opened' ? 'read' : newStatus, at });
      if (newStatus === 'delivered') msg.deliveredAt = at;
      if (newStatus === 'read') {
        msg.readAt = at;
        msg.deliveredAt ??= at;
        // Open tracking relies on image loading; privacy proxies make it an estimate.
        msg.set('interactive.openEstimated', true);
        msg.markModified('interactive');
      }
    }
    await msg.save();
    if (ev.kind === 'bounced' && address) await markBad(orgId, address, ev.detail);
    if (ev.kind === 'returned') await checkContact(orgId, customerId);
    if (['delivered', 'opened', 'clicked'].includes(ev.kind) && msg.status !== 'failed') await markArrived(orgId, customerId);
    if (['clicked', 'bounced', 'returned', 'complained', 'opened'].includes(ev.kind)) {
      await logActivity({ organizationId: orgId, customerId, type: 'email_event', title: `Email ${ev.kind}${ev.kind === 'opened' ? ' (estimated)' : ''}: ${msg.subject ?? ''}`, body: ev.detail, refType: 'message', refId: String(msg._id) });
    }
    bus.emit('email.event', { organizationId: orgId, customerId, messageId: String(msg._id), event: ev.kind === 'returned' ? 'soft_bounced' : ev.kind });
    await publishRealtime(orgId, 'message.status', { messageId: String(msg._id), status: msg.status });
    applied++;
  }
  return { applied };
};

// ---------- Routes ----------
export const emailWebhookRouter = Router();
const oid = /^[a-f0-9]{24}$/;

emailWebhookRouter.post('/resend/:integrationId', h(async (req, res) => {
  const integrationId = String(req.params.integrationId);
  const doc = oid.test(integrationId) ? await IntegrationModel.findOne({ _id: integrationId, provider: 'resend' }).lean() : null;
  if (!doc) { res.sendStatus(404); return; }
  const integ = await getIntegration<{ webhookSecret?: string }, unknown>(String(doc.organizationId), 'resend', doc.accountKey, { allowError: true });
  const raw = req.rawBody?.toString('utf8') ?? '';
  if (!integ.credentials.webhookSecret || !verifySvix(integ.credentials.webhookSecret, req.headers as Record<string, string>, raw)) {
    await logIntegration(String(doc.organizationId), 'resend', 'webhook', false, 'Invalid webhook signature');
    res.sendStatus(401);
    return;
  }
  // Svix retries with the same svix-id: dedupe.
  const fresh = await redis().set(`emailwh:${req.headers['svix-id']}`, '1', 'EX', 86_400, 'NX');
  const events = normalizeResend(req.body);
  if (fresh && events.length) await enqueue(QUEUES.email, 'webhook', { organizationId: String(doc.organizationId), provider: 'resend', events });
  res.sendStatus(200);
}));

emailWebhookRouter.post('/ses/:integrationId', express.text({ type: '*/*', limit: '256kb' }), h(async (req, res) => {
  const integrationId = String(req.params.integrationId);
  const doc = oid.test(integrationId) ? await IntegrationModel.findOne({ _id: integrationId, provider: 'ses' }).lean() : null;
  if (!doc) { res.sendStatus(404); return; }
  let m: SnsMessage;
  try { m = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { res.sendStatus(400); return; }
  const valid = await verifySns(m).catch((err) => { logger.warn({ err }, 'SNS verification error'); return false; });
  if (!valid) {
    await logIntegration(String(doc.organizationId), 'ses', 'webhook', false, 'Invalid SNS signature');
    res.sendStatus(401);
    return;
  }
  // A valid SNS signature only proves AWS sent it, not that it is this sender's topic: anyone can create a topic
  // and subscribe this address. Remember the topic this integration subscribed to and refuse all others.
  const topics = ((doc.config as { snsTopicArns?: string[] } | undefined)?.snsTopicArns ?? []).filter(Boolean);
  if (topics.length && !topics.includes(m.TopicArn)) {
    await logIntegration(String(doc.organizationId), 'ses', 'webhook', false, `Ignored SNS message from an unknown topic: ${String(m.TopicArn).slice(0, 200)}`);
    res.sendStatus(403);
    return;
  }
  const rememberTopic = () => (topics.length || !m.TopicArn ? Promise.resolve() : IntegrationModel.updateOne({ _id: doc._id }, { $addToSet: { 'config.snsTopicArns': m.TopicArn } }).then(() => undefined));
  if (m.Type === 'SubscriptionConfirmation' && m.SubscribeURL) {
    const u = new URL(m.SubscribeURL);
    if (u.protocol !== 'https:' || !SNS_HOST.test(u.hostname)) { res.sendStatus(400); return; }
    const r = await httpJson(m.SubscribeURL, { method: 'GET', timeoutMs: 5000 });
    if (r.ok) await rememberTopic();
    await logIntegration(String(doc.organizationId), 'ses', 'sns_subscribe', r.ok, r.ok ? `Subscribed to ${m.TopicArn}` : `HTTP ${r.status}`);
    res.sendStatus(r.ok ? 200 : 502);
    return;
  }
  if (m.Type === 'Notification') {
    await rememberTopic(); // set up before topic pinning existed: the first topic seen becomes the trusted one
    const fresh = await redis().set(`emailwh:sns:${m.MessageId}`, '1', 'EX', 86_400, 'NX');
    let inner: unknown;
    try { inner = JSON.parse(m.Message); } catch { inner = null; }
    const events = inner ? normalizeSes(inner as never) : [];
    if (fresh && events.length) await enqueue(QUEUES.email, 'webhook', { organizationId: String(doc.organizationId), provider: 'ses', events });
  }
  res.sendStatus(200);
}));

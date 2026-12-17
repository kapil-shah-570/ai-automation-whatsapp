import crypto from 'node:crypto';
import type { Job } from 'bullmq';
import { Router } from 'express';
import { env } from '../../config/env';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { logger } from '../../common/logger';
import { decryptJson, sha256, timingSafeEqualStr } from '../../common/utils/crypto';
import { IntegrationModel } from '../integrations/integration.model';
import { findIntegrationByLookup, logIntegration } from '../integrations/integrations.service';
import { enqueue, QUEUES } from '../../queue/queues';
import { CustomerModel } from '../customers/customer.model';
import { MessageModel, type MessageStatus } from '../conversations/message.model';
import { getOrCreateConversation, touchConversation } from '../conversations/conversations.service';
import { logActivity } from '../customers/activity.service';
import { setConsent } from '../customers/customers.service';
import { normalizePhone } from '../../common/utils/phone';
import { publishRealtime } from '../../events/realtime';
import { bus } from '../../events/bus';
import { queueWhatsAppMessage } from '../whatsapp/whatsapp.service';
import { rateLimit } from '../../middleware/rate-limit';

export const whatsappWebhookRouter = Router();

/** Meta webhook verification handshake. Accepts the platform token or any org's per-integration token. */
whatsappWebhookRouter.get('/', h(async (req, res) => {
  const mode = req.query['hub.mode'];
  const token = String(req.query['hub.verify_token'] ?? '');
  const challenge = String(req.query['hub.challenge'] ?? '');
  if (mode !== 'subscribe' || !token) { res.sendStatus(403); return; }
  const platformOk = !!env.WHATSAPP_WEBHOOK_VERIFY_TOKEN && timingSafeEqualStr(token, env.WHATSAPP_WEBHOOK_VERIFY_TOKEN);
  const orgOk = platformOk || !!(await IntegrationModel.exists({ provider: 'whatsapp', 'config.verifyToken': token }));
  if (!orgOk) { res.sendStatus(403); return; }
  res.status(200).type('text/plain').send(challenge);
}));

/** Candidate app secrets: platform secret + the secret stored on the integration that owns the phone number. */
const candidateSecrets = async (body: any): Promise<string[]> => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const secrets = env.WHATSAPP_APP_SECRET ? [env.WHATSAPP_APP_SECRET] : [];
  const pnid = body?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id;
  if (pnid) {
    const integ = await findIntegrationByLookup('whatsapp', String(pnid));
    if (integ?.credentials) {
      const creds = decryptJson<{ appSecret?: string }>(integ.credentials);
      if (creds.appSecret) secrets.push(creds.appSecret);
    }
  }
  return secrets;
};

export const verifySignature = (raw: Buffer, header: string | undefined, secrets: string[]) => {
  if (!header?.startsWith('sha256=') || !secrets.length) return false;
  const sig = header.slice(7);
  return secrets.some((s) => timingSafeEqualStr(crypto.createHmac('sha256', s).update(raw).digest('hex'), sig));
};

whatsappWebhookRouter.post('/', rateLimit({ windowSec: 60, max: 3000, prefix: 'wa-hook', key: (r) => r.ip ?? '' }), h(async (req, res) => {
  const raw = req.rawBody ?? Buffer.from('');
  const secrets = await candidateSecrets(req.body);
  if (!verifySignature(raw, req.header('x-hub-signature-256'), secrets)) {
    logger.warn({ ip: req.ip, hasSecrets: secrets.length > 0 }, 'Rejected WhatsApp webhook: invalid signature');
    res.sendStatus(401);
    return;
  }
  if (req.body?.object !== 'whatsapp_business_account') { res.sendStatus(200); return; }
  // Acknowledge fast; process durably in the worker. Duplicate deliveries share a job id.
  await enqueue(QUEUES.whatsapp, 'webhook', { payload: req.body }, { idempotencyKey: `wa-hook-${sha256(raw.toString('utf8'))}` });
  res.sendStatus(200);
}));

const OPT_OUT = new Set(['STOP', 'STOP ALL', 'STOPALL', 'UNSUBSCRIBE', 'OPT OUT', 'OPTOUT', 'END', 'QUIT']);
const OPT_IN = new Set(['START', 'SUBSCRIBE', 'OPT IN', 'OPTIN', 'UNSTOP']);
const STATUS_RANK: Record<string, number> = { queued: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

const extractBody = (m: any): { type: string; body?: string; media?: Record<string, unknown>; interactive?: unknown } => { // eslint-disable-line @typescript-eslint/no-explicit-any
  switch (m.type) {
    case 'text': return { type: 'text', body: m.text?.body };
    case 'button': return { type: 'button', body: m.button?.text, interactive: m.button };
    case 'interactive': return { type: 'interactive', body: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title, interactive: m.interactive };
    case 'image': case 'video': case 'audio': case 'document': case 'sticker': {
      const media = m[m.type] ?? {};
      return { type: m.type, body: media.caption, media: { id: media.id, mimeType: media.mime_type, caption: media.caption, filename: media.filename } };
    }
    case 'location': return { type: 'location', body: `📍 ${m.location?.name ?? ''} ${m.location?.latitude},${m.location?.longitude}`.trim() };
    case 'reaction': return { type: 'reaction', body: m.reaction?.emoji };
    case 'contacts': {
      // Shared contact cards: keep names and numbers as text so staff and the AI can use them.
      const cards = (m.contacts ?? []).slice(0, 5).map((c: any) => [c.name?.formatted_name, ...(c.phones ?? []).map((p: any) => p.phone), ...(c.emails ?? []).map((e: any) => e.email)].filter(Boolean).join(', ')); // eslint-disable-line @typescript-eslint/no-explicit-any
      return { type: 'contacts', body: cards.length ? `Shared contact: ${cards.join(' | ')}` : '[contact card]' };
    }
    default: return { type: 'unsupported', body: `[${m.type} message not supported]` };
  }
};

const handleInbound = async (orgId: string, m: any, contacts: any[]) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (await MessageModel.exists({ providerMessageId: m.id })) return;
  const phone = normalizePhone(`+${m.from}`);
  if (!phone) return;
  const profileName = contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
  const at = m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date();
  let customer = await CustomerModel.findOneAndUpdate({ organizationId: orgId, phone }, { lastInboundAt: at, lastActivityAt: at }, { returnDocument: 'after' });
  let isNew = false;
  if (!customer) {
    try {
      customer = await CustomerModel.create({ organizationId: orgId, phone, fullName: profileName || phone, source: 'whatsapp', lastInboundAt: at, lastActivityAt: at });
      isNew = true;
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      customer = (await CustomerModel.findOne({ organizationId: orgId, phone }))!;
    }
  }
  const customerId = String(customer._id);
  const convo = await getOrCreateConversation(orgId, customerId, 'whatsapp');
  const ex = extractBody(m);
  let msg;
  try {
    msg = await new MessageModel({
      organizationId: orgId, conversationId: convo._id, customerId, channel: 'whatsapp', direction: 'inbound', type: ex.type, body: ex.body,
      media: ex.media, interactive: ex.interactive, status: 'received', statusHistory: [{ status: 'received', at }], providerMessageId: m.id, source: 'customer', createdAt: at,
    }).save();
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return; // concurrent duplicate delivery
    throw err;
  }
  await touchConversation(String(convo._id), { direction: 'inbound', preview: ex.body ?? `[${ex.type}]`, at });
  await logActivity({ organizationId: orgId, customerId, type: 'whatsapp_received', title: 'WhatsApp message received', body: ex.body?.slice(0, 500), refType: 'message', refId: String(msg._id) });
  if (isNew) bus.emit('customer.created', { organizationId: orgId, customerId, source: 'whatsapp' });
  await publishRealtime(orgId, 'message.created', { conversationId: String(convo._id), messageId: String(msg._id), direction: 'inbound' });

  const keyword = (ex.body ?? '').trim().toUpperCase();
  if (OPT_OUT.has(keyword)) {
    await setConsent(orgId, undefined, customerId, 'whatsapp', 'opted_out', 'whatsapp_keyword', `Customer sent "${keyword}"`);
    await queueWhatsAppMessage({ organizationId: orgId, customerId, source: 'system', purpose: 'service', personalize: false, message: { type: 'text', text: 'You have been unsubscribed and will no longer receive messages from us. Reply START to resubscribe.' } }).catch(() => undefined);
    return;
  }
  if (OPT_IN.has(keyword)) {
    await setConsent(orgId, undefined, customerId, 'whatsapp', 'opted_in', 'whatsapp_keyword', `Customer sent "${keyword}"`);
    await queueWhatsAppMessage({ organizationId: orgId, customerId, source: 'system', purpose: 'service', personalize: false, message: { type: 'text', text: 'You are subscribed. Reply STOP at any time to unsubscribe.' } }).catch(() => undefined);
    return;
  }
  bus.emit('whatsapp.message_received', { organizationId: orgId, customerId, conversationId: String(convo._id), messageId: String(msg._id), text: ex.body ?? '' });
};

const handleStatus = async (orgId: string, s: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const msg = await MessageModel.findOne({ organizationId: orgId, providerMessageId: s.id });
  if (!msg) return;
  const status = s.status as MessageStatus;
  if ((STATUS_RANK[status] ?? -1) <= (STATUS_RANK[msg.status] ?? -1) && status !== 'failed') return; // out-of-order delivery
  const at = s.timestamp ? new Date(Number(s.timestamp) * 1000) : new Date();
  msg.status = status;
  msg.statusHistory.push({ status, at });
  if (status === 'delivered') msg.deliveredAt = at;
  if (status === 'read') { msg.readAt = at; msg.deliveredAt ??= at; }
  if (status === 'failed') {
    const e = s.errors?.[0];
    msg.failedAt = at;
    msg.error = { code: String(e?.code ?? 'UNKNOWN'), message: e?.error_data?.details ?? e?.message ?? e?.title ?? 'Delivery failed' };
  }
  await msg.save();
  await publishRealtime(orgId, 'message.status', { messageId: String(msg._id), conversationId: String(msg.conversationId), status });
  bus.emit('custom.event', { organizationId: orgId, name: 'message.status', payload: { messageId: String(msg._id), status, campaignId: msg.campaignId ? String(msg.campaignId) : undefined } });
};

/** Worker: processes a verified webhook payload. */
export const processWhatsAppWebhook = async (job: Job<{ payload: any }>) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  let handled = 0;
  for (const entry of job.data.payload?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== 'messages') continue;
      const v = change.value ?? {};
      const pnid = v.metadata?.phone_number_id;
      const integ = pnid ? await findIntegrationByLookup('whatsapp', String(pnid)) : null;
      if (!integ) { logger.warn({ pnid }, 'WhatsApp webhook for unknown phone number id'); continue; }
      const orgId = String(integ.organizationId);
      for (const m of v.messages ?? []) { await handleInbound(orgId, m, v.contacts ?? []); handled++; }
      for (const s of v.statuses ?? []) { await handleStatus(orgId, s); handled++; }
      for (const e of v.errors ?? []) await logIntegration(orgId, 'whatsapp', 'webhook.error', false, e.message ?? e.title, e);
    }
  }
  return { handled };
};

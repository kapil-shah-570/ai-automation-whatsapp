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
import { applyTemplateStatus, queueWhatsAppMessage } from '../whatsapp/whatsapp.service';
import { explainWaError } from '../whatsapp/wa-errors';
import { rateLimit } from '../../middleware/rate-limit';
import { touchWebhookState } from './webhook-state.model';

export const whatsappWebhookRouter = Router();

/**
 * A webhook signed with the platform app secret comes from Meta, so the whole payload is authentic and every
 * entry is processed with no limit — this is the normal path when businesses connect to the platform's own Meta
 * app, where one delivery may batch many businesses' events. Only when a business uses its OWN Meta app does each
 * entry have to be checked against that business's own secret; such a delivery is for a single WhatsApp account
 * (one entry), so these caps never drop genuine traffic. They only bound how much work an untrusted payload can
 * force during per-entry verification, and a payload over them is rejected whole, never processed in part.
 */
const MAX_WEBHOOK_ENTRIES = 50;
const MAX_WEBHOOK_CHANGES = 50;

/** Meta webhook verification handshake. Accepts the platform token or any org's per-integration token. */
whatsappWebhookRouter.get('/', h(async (req, res) => {
  const mode = req.query['hub.mode'];
  const token = String(req.query['hub.verify_token'] ?? '');
  const challenge = String(req.query['hub.challenge'] ?? '');
  if (mode !== 'subscribe' || !token) { res.sendStatus(403); return; }
  const platformOk = !!env.WHATSAPP_WEBHOOK_VERIFY_TOKEN && timingSafeEqualStr(token, env.WHATSAPP_WEBHOOK_VERIFY_TOKEN);
  const org = await IntegrationModel.findOne({ provider: 'whatsapp', 'config.verifyToken': token }).select('organizationId').lean();
  if (!platformOk && !org) {
    logger.warn({ ip: req.ip }, 'WhatsApp webhook verification failed: unknown verify token');
    res.sendStatus(403);
    return;
  }
  const now = new Date();
  if (org) await touchWebhookState(org.organizationId, { verifiedAt: now, verifiedWith: 'organization' });
  // The platform token is shared: every organization using it counts as verified.
  else await IntegrationModel.find({ provider: 'whatsapp', status: { $ne: 'disconnected' } }).select('organizationId').lean()
    .then((all) => Promise.all(all.map((i) => touchWebhookState(i.organizationId, { verifiedAt: now, verifiedWith: 'platform' }))));
  res.status(200).type('text/plain').send(challenge);
}));

/**
 * The integration an event belongs to: by phone number ID (messages, statuses), or by WhatsApp Business Account ID
 * (entry.id: template reviews and account events carry no phone number). Supports many accounts side by side.
 */
export const integrationForEntry = async (entry: any, change?: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const pnid = (change ?? entry?.changes?.[0])?.value?.metadata?.phone_number_id;
  if (pnid) {
    const byPhone = await findIntegrationByLookup('whatsapp', String(pnid));
    if (byPhone) return byPhone;
  }
  return entry?.id ? IntegrationModel.findOne({ provider: 'whatsapp', 'config.wabaId': String(entry.id), lookupKey: { $exists: true, $ne: null }, status: { $ne: 'disconnected' } }).select('+credentials').lean() : null;
};

/**
 * The integrations a webhook payload touches, each with the app secrets that may sign for it (the platform
 * secret + that integration's own). A payload can carry several entries, and the worker routes every entry to
 * its own organization, so each one must be covered: otherwise a payload signed with one organization's secret
 * could smuggle in events for another organization's number.
 */
const payloadIntegrations = async (body: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const platform = env.WHATSAPP_APP_SECRET ? [env.WHATSAPP_APP_SECRET] : [];
  const entries = Array.isArray(body?.entry) ? body.entry : [];
  // More entries than we will verify → tell the caller to reject the whole payload (never verify or act on a subset).
  if (entries.length > MAX_WEBHOOK_ENTRIES) return { platform, integrations: [], truncated: true };
  const found = new Map<string, { organizationId: unknown; secrets: string[] }>();
  let truncated = false;
  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    if (changes.length > MAX_WEBHOOK_CHANGES) { truncated = true; break; }
    for (const change of (changes.length ? changes : [undefined])) {
      const integ = await integrationForEntry(entry, change);
      if (!integ || found.has(String(integ._id))) continue;
      const own = integ.credentials ? decryptJson<{ appSecret?: string }>(integ.credentials).appSecret : undefined;
      found.set(String(integ._id), { organizationId: integ.organizationId, secrets: [...platform, ...(own ? [own] : [])] });
    }
  }
  return { platform, integrations: [...found.values()], truncated };
};

export const verifySignature = (raw: Buffer, header: string | undefined, secrets: string[]) => {
  if (!header?.startsWith('sha256=') || !secrets.length) return false;
  const sig = header.slice(7);
  return secrets.some((s) => timingSafeEqualStr(crypto.createHmac('sha256', s).update(raw).digest('hex'), sig));
};

whatsappWebhookRouter.post('/', rateLimit({ windowSec: 60, max: 3000, prefix: 'wa-hook', key: (r) => r.ip ?? '' }), h(async (req, res) => {
  const raw = req.rawBody ?? Buffer.from('');
  const sig = req.header('x-hub-signature-256');
  const platform = env.WHATSAPP_APP_SECRET ? [env.WHATSAPP_APP_SECRET] : [];

  // Fast path: a signature made with the platform app secret can only come from Meta, so the whole payload is
  // authentic and every entry is processed — no per-entry limit, so large batched deliveries are never truncated.
  const platformSigned = platform.length > 0 && verifySignature(raw, sig, platform);

  let valid = platformSigned;
  let truncated = false;
  let organizationId: unknown;
  let secrets: string[] = platform;
  if (!platformSigned) {
    // A business on its OWN Meta app: every entry must be signed by that business's own app secret, and a payload
    // with more entries/changes than we verify is rejected whole (so nothing unverified can ride in behind it).
    const scan = await payloadIntegrations(req.body);
    truncated = scan.truncated;
    const bad = scan.integrations.find((i) => !verifySignature(raw, sig, i.secrets));
    valid = !truncated && scan.integrations.length > 0 && !bad;
    organizationId = (bad ?? scan.integrations[0])?.organizationId;
    secrets = bad?.secrets ?? scan.integrations[0]?.secrets ?? platform;
  }
  if (!valid) {
    const why = truncated ? 'Payload carried more entries than can be verified and was rejected.'
      : !secrets.length ? 'No app secret saved: add the Meta App Secret to the WhatsApp connection.'
      : !sig ? 'Request had no X-Hub-Signature-256 header.'
      : 'Signature did not match: the App Secret saved does not belong to the Meta app sending this webhook.';
    logger.warn({ ip: req.ip, truncated, hasSecrets: secrets.length > 0 }, 'Rejected WhatsApp webhook: invalid signature');
    if (organizationId) {
      await touchWebhookState(organizationId, { lastErrorAt: new Date(), lastError: why });
      await logIntegration(String(organizationId), 'whatsapp', 'webhook.signature_invalid', false, why);
    }
    res.sendStatus(401);
    return;
  }
  if (req.body?.object !== 'whatsapp_business_account') { res.sendStatus(200); return; }
  // The number this delivery is for, so the WhatsApp settings page can show "last received" (resolved once).
  if (!organizationId) organizationId = (await integrationForEntry(req.body?.entry?.[0]))?.organizationId;
  if (organizationId) {
    const field = req.body?.entry?.[0]?.changes?.[0]?.field;
    const v = req.body?.entry?.[0]?.changes?.[0]?.value ?? {};
    await touchWebhookState(organizationId, { lastReceivedAt: new Date(), lastEventType: v.messages ? 'message' : v.statuses ? 'status' : field ?? 'event' }, { received: 1 });
  }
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
    case 'interactive': return { type: 'interactive', body: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? (m.interactive?.nfm_reply ? '[form reply]' : undefined), interactive: m.interactive };
    case 'image': case 'video': case 'audio': case 'document': case 'sticker': {
      const media = m[m.type] ?? {};
      return { type: m.type, body: media.caption, media: { id: media.id, mimeType: media.mime_type, caption: media.caption, filename: media.filename } };
    }
    case 'location': {
      const l = m.location ?? {};
      const where = [l.name, l.address].filter(Boolean).join(', ');
      return { type: 'location', body: `📍 ${where ? `${where} ` : ''}https://maps.google.com/?q=${l.latitude},${l.longitude}`, interactive: { location: { latitude: l.latitude, longitude: l.longitude, name: l.name, address: l.address } } };
    }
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
    await queueWhatsAppMessage({ organizationId: orgId, customerId, source: 'system', purpose: 'service', personalize: false, optOutConfirmation: true, message: { type: 'text', text: 'You have been unsubscribed and will no longer receive messages from us. Reply START to resubscribe.' } }).catch(() => undefined);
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
    msg.error = { code: String(e?.code ?? 'UNKNOWN'), message: explainWaError(e?.code, e?.error_data?.details ?? e?.message ?? e?.title ?? 'Delivery failed') };
  }
  await msg.save();
  await publishRealtime(orgId, 'message.status', { messageId: String(msg._id), conversationId: String(msg.conversationId), status });
  bus.emit('custom.event', { organizationId: orgId, name: 'message.status', payload: { messageId: String(msg._id), status, campaignId: msg.campaignId ? String(msg.campaignId) : undefined } });
};

/** Worker: processes a verified webhook payload. */
export const processWhatsAppWebhook = async (job: Job<{ payload: any }>) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  let handled = 0;
  // The HTTP handler verified the whole payload's signature before enqueuing, so every entry here is authentic.
  for (const entry of job.data.payload?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field === 'message_template_status_update') {
        // Only templates of the organization this entry was signed for.
        const owner = await integrationForEntry(entry, change);
        if (owner && await applyTemplateStatus(String(owner.organizationId), change.value ?? {})) handled++;
        continue;
      }
      if (change.field !== 'messages') continue;
      const v = change.value ?? {};
      const integ = await integrationForEntry(entry, change);
      if (!integ) { logger.warn({ pnid: v.metadata?.phone_number_id, waba: entry.id }, 'WhatsApp webhook for an unknown phone number / account'); continue; }
      const orgId = String(integ.organizationId);
      for (const m of v.messages ?? []) {
        try { await handleInbound(orgId, m, v.contacts ?? []); handled++; } catch (err) {
          await logIntegration(orgId, 'whatsapp', 'webhook.error', false, `Could not save an incoming ${m.type ?? ''} message: ${(err as Error).message}`);
          await touchWebhookState(orgId, { lastErrorAt: new Date(), lastError: (err as Error).message });
          throw err; // retried by the queue; duplicates are skipped by message id
        }
      }
      for (const s of v.statuses ?? []) { await handleStatus(orgId, s); handled++; }
      for (const e of v.errors ?? []) await logIntegration(orgId, 'whatsapp', 'webhook.error', false, e.message ?? e.title, e);
    }
  }
  return { handled };
};

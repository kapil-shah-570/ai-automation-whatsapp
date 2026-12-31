import { hasDifferentKey } from '../../integrations/key-guard';
import { assertPublicHost } from '../../../common/utils/safe-net';
import { mailAllowPrivateHosts } from '../../../config/env';
import crypto from 'node:crypto';
import { Schema, model } from 'mongoose';
import { simpleParser, type ParsedMail } from 'mailparser';
import { MessageModel } from '../../conversations/message.model';
import { getOrCreateConversation, touchConversation } from '../../conversations/conversations.service';
import { CustomerModel } from '../../customers/customer.model';
import { logActivity } from '../../customers/activity.service';
import { getIntegration, logIntegration, markIntegrationError } from '../../integrations/integrations.service';
import { IntegrationModel } from '../../integrations/integration.model';
import { acquireLock } from '../../../database/redis';
import { enqueue, QUEUES } from '../../../queue/queues';
import { publishRealtime } from '../../../events/realtime';
import { bus } from '../../../events/bus';
import { logger } from '../../../common/logger';
import { AppError } from '../../../common/errors';
import { notify } from '../../notifications/notifications.service';
import { imapClient, type MailboxConfig } from '../providers/mailbox/mailbox.provider';
import { checkContact } from '../health/contact-check.service';
import { applyBounce, parseBounce } from './bounce';
import { htmlToText } from '../sending/email.service';

/** Per-mailbox read cursor. Baseline is taken on first poll so existing mail is never processed. */
const mailboxStateSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    accountKey: { type: String, required: true },
    identity: String,
    uidValidity: String,
    lastUid: { type: Number, default: 0 },
    lastPolledAt: Date,
    lastError: String,
    received: { type: Number, default: 0 },
    ignored: { type: Number, default: 0 },
    /** Why emails were not put in the Inbox, counted by reason (newsletter, auto-reply, bounce…), so nothing disappears silently. */
    skippedBy: { type: Map, of: Number, default: {} },
    /** Emails of ours that came back undelivered. */
    returned: { type: Number, default: 0 },
    /** One look back for returned emails that arrived before the app could read them: last UID looked at, and finished or not. */
    lookBack: { uid: { type: Number, default: 0 }, done: { type: Boolean, default: false } },
  },
  { timestamps: true },
);
mailboxStateSchema.index({ organizationId: 1, accountKey: 1 }, { unique: true });
export const MailboxStateModel = model('MailboxState', mailboxStateSchema);

const MAX_PER_POLL = 100;
/**
 * Bytes read per email. Text comes before attachments in an email, so 8 MB covers the full text of any email,
 * while a message with 25 MB of attachments no longer stalls the mailbox check (attachment names stay listed).
 */
const MAX_FETCH_BYTES = 8 * 1024 * 1024;
const POLL_SLOT_MS = 30_000;
const LOOK_BACK_DAYS = 14;
/** A delivery report is small; the returned email inside it can be cut off. */
const MAX_REPORT_BYTES = 512 * 1024;

/**
 * Returns why a message is machine-generated (and must never get an auto-reply), or null.
 * Covers RFC 3834 Auto-Submitted, bulk/list mail, bounces, out-of-office replies and no-reply senders.
 */
export const automatedReason = (headers: Map<string, unknown>, from: string, subject = ''): string | null => {
  const h = (k: string) => { const v = headers.get(k); return typeof v === 'string' ? v.toLowerCase() : v ? JSON.stringify(v).toLowerCase() : ''; };
  const auto = h('auto-submitted');
  if (auto && auto !== 'no') return 'auto_submitted';
  if (['bulk', 'junk', 'list', 'auto_reply'].some((p) => h('precedence').includes(p))) return 'bulk_precedence';
  // mailparser groups List-* headers under a single "list" key.
  if (headers.has('list') || headers.has('list-id') || headers.has('list-unsubscribe')) return 'mailing_list';
  if (headers.has('x-autoreply') || headers.has('x-autorespond') || headers.has('x-auto-response-suppress') && h('x-auto-response-suppress').includes('all')) return 'auto_responder';
  if (h('content-type').includes('multipart/report')) return 'delivery_report';
  if (/^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|bounces?|notifications?)([+@.-]|$)/i.test(from)) return 'system_sender';
  if (/^(auto(matic)? ?reply|out of (the )?office|undeliverable|delivery status notification|mail delivery failed)/i.test(subject.trim())) return 'auto_reply_subject';
  return null;
};

/** Removes quoted earlier messages and signatures delimiters so the AI sees only the new text. */
export const stripQuotedReply = (text: string) => {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    const next = `${l} ${lines[i + 1] ?? ''}`;
    if (/^On .{4,200}wrote:\s*$/i.test(l.trim()) || /^On .{4,200}$/i.test(l.trim()) && /wrote:\s*$/i.test(next.trim())) break;
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(l.trim()) || /^_{10,}$/.test(l.trim())) break;
    if (/^From:\s.+/i.test(l.trim()) && /^(Sent|Date):\s/i.test((lines[i + 1] ?? '').trim())) break;
    if (/^--\s*$/.test(l)) break; // standard signature delimiter
    if (/^>/.test(l.trim())) continue;
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
};

const refList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split(/\s+/).filter(Boolean) : []);

/** Stores one parsed inbound email as a conversation message. Idempotent per Message-ID. */
export const processInboundEmail = async (orgId: string, accountKey: string, ownAddress: string, mail: ParsedMail) => {
  const sender = mail.from?.value?.[0];
  const address = sender?.address?.trim().toLowerCase();
  if (!address || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) return { skipped: 'no_sender' };
  if (address === ownAddress.toLowerCase()) return { skipped: 'own_address' };
  const subject = (mail.subject ?? '').trim().slice(0, 300);
  const automated = automatedReason(mail.headers as Map<string, unknown>, address, subject);
  if (automated) return { skipped: automated };

  const messageId = (mail.messageId ?? `<${crypto.createHash('sha1').update(`${address}|${mail.date?.toISOString()}|${subject}`).digest('hex')}@generated>`).slice(0, 500);
  const providerMessageId = `mailbox:${orgId}:${messageId}`;
  if (await MessageModel.exists({ providerMessageId })) return { skipped: 'duplicate' };

  const full = (mail.text ?? (mail.html ? htmlToText(mail.html) : '')).trim();
  const body = (stripQuotedReply(full) || full).slice(0, 20_000);
  if (!body && !subject) return { skipped: 'empty' };

  const at = new Date();
  let isNew = false;
  let customer = await CustomerModel.findOneAndUpdate({ organizationId: orgId, email: address }, { lastActivityAt: at }, { returnDocument: 'after' });
  if (!customer) {
    try {
      // Consent stays "unknown": writing to us allows a service reply, never marketing.
      customer = await CustomerModel.create({ organizationId: orgId, email: address, fullName: sender?.name?.trim() || address.split('@')[0], source: 'email', lastActivityAt: at });
      isNew = true;
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      customer = (await CustomerModel.findOne({ organizationId: orgId, email: address }))!;
    }
  }
  const customerId = String(customer._id);
  const convo = await getOrCreateConversation(orgId, customerId, 'email');
  let msg;
  try {
    msg = await new MessageModel({
      organizationId: orgId, conversationId: convo._id, customerId, channel: 'email', direction: 'inbound', type: 'email', subject, body,
      status: 'received', statusHistory: [{ status: 'received', at }], providerMessageId, source: 'customer',
      interactive: {
        provider: 'mailbox', accountKey, messageId, inReplyTo: mail.inReplyTo, references: refList(mail.references),
        attachments: (mail.attachments ?? []).slice(0, 20).map((a) => ({ filename: a.filename, contentType: a.contentType, size: a.size })),
      },
    }).save();
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return { skipped: 'duplicate' };
    throw err;
  }
  await touchConversation(String(convo._id), { direction: 'inbound', preview: subject || body, at });
  await checkContact(orgId, customerId); // they wrote from it, so the address works
  await logActivity({ organizationId: orgId, customerId, type: 'email_received', title: `Email received: ${subject || '(no subject)'}`, body: body.slice(0, 500), refType: 'message', refId: String(msg._id) });
  if (isNew) bus.emit('customer.created', { organizationId: orgId, customerId, source: 'email' });
  await publishRealtime(orgId, 'message.created', { conversationId: String(convo._id), messageId: String(msg._id), direction: 'inbound' });
  bus.emit('email.message_received', { organizationId: orgId, customerId, conversationId: String(convo._id), messageId: String(msg._id), text: body });
  return { messageId: String(msg._id), customerId, isNewCustomer: isNew };
};

/** A delivery report about one of our emails? Then that message is marked as failed. Never stops the mailbox check. */
const readReturned = async (orgId: string, source: Buffer, mail: ParsedMail) => {
  const bounce = parseBounce(source.toString('utf8'), mail);
  return !!bounce && (await applyBounce(orgId, bounce, mail.date)).matched;
};

/** Reads delivery reports that arrived earlier, some per check. Nothing else from old mail is read or answered. */
const lookBackForReturned = async (orgId: string, client: ReturnType<typeof imapClient>, state: InstanceType<typeof MailboxStateModel>) => {
  if (state.lookBack?.done) return 0;
  const after = state.lookBack?.uid ?? 0;
  const found = (await client.search({ uid: `${after + 1}:*`, since: new Date(Date.now() - LOOK_BACK_DAYS * 86400_000), or: [{ from: 'mailer-daemon' }, { from: 'postmaster' }] }, { uid: true })) || [];
  const all = found.filter((u) => u > after && u <= state.lastUid).sort((a, b) => a - b);
  const uids = all.slice(0, MAX_PER_POLL);
  let returned = 0;
  for (const uid of uids) {
    const m = await client.fetchOne(String(uid), { source: { maxLength: MAX_REPORT_BYTES } }, { uid: true });
    if (!m || !m.source) continue;
    try { if (await readReturned(orgId, m.source, await simpleParser(m.source))) returned++; } catch (err) { logger.warn({ err, orgId, uid }, 'Could not read a returned email'); }
  }
  await MailboxStateModel.updateOne({ _id: state._id }, { lookBack: { uid: uids.at(-1) ?? after, done: all.length === uids.length }, $inc: { returned } });
  return returned;
};

/** Reads new mail from one connected mailbox. Safe to run concurrently (Redis lock) and repeatedly. */
export const pollMailbox = async (orgId: string, accountKey: string) => {
  const release = await acquireLock(`mailbox-poll:${orgId}:${accountKey}`, 5 * 60_000);
  if (!release) return { skipped: 'locked' };
  const stats = { received: 0, ignored: 0, returned: 0, baseline: false };
  try {
    let integ;
    try {
      integ = await getIntegration<{ username: string; password: string }, MailboxConfig>(orgId, 'mailbox', accountKey);
    } catch (err) {
      // Disconnected meanwhile, or the saved password cannot be read. Checking again in 30 seconds will not help, so this
      // is not a failed job. The connection's status stays: another server with the right key may be using it.
      if (!(err instanceof AppError) || err.code !== 'INTEGRATION_NOT_CONFIGURED') throw err;
      // The servers with the right key read this mailbox: no false alarm, and their status stays as it is.
      if (hasDifferentKey()) return { ...stats, skipped: 'different ENCRYPTION_KEY' };
      await MailboxStateModel.updateOne({ organizationId: orgId, accountKey }, { lastError: err.message, lastPolledAt: new Date() }, { upsert: true });
      if ((err.details as { reason?: string } | undefined)?.reason === 'unreadable_credentials') {
        await notify({ organizationId: orgId, category: 'integrations', severity: 'error', title: 'Receiving emails stopped', body: err.message, link: '/integrations', permission: 'integrations:manage', dedupeKey: `mailbox-unreadable-${accountKey}-${new Date().toISOString().slice(0, 10)}` });
      }
      return { ...stats, error: err.message };
    }
    const cfg = integ.config;
    const identity = `${integ.credentials.username}@${cfg.imapHost}`;
    await assertPublicHost(cfg.imapHost, mailAllowPrivateHosts);
    const client = imapClient(integ.credentials, cfg);
    try {
      await client.connect();
      const lock = await client.getMailboxLock('INBOX');
      try {
        const box = client.mailbox;
        if (!box) throw new Error('INBOX could not be opened');
        const uidValidity = String(box.uidValidity);
        const state = await MailboxStateModel.findOne({ organizationId: orgId, accountKey });
        if (!state || state.identity !== identity || state.uidValidity !== uidValidity) {
          await MailboxStateModel.updateOne({ organizationId: orgId, accountKey }, { identity, uidValidity, lastUid: Math.max(0, (box.uidNext ?? 1) - 1), lastPolledAt: new Date(), lastError: null }, { upsert: true });
          stats.baseline = true;
          return stats;
        }
        const uids = ((await client.search({ uid: `${state.lastUid + 1}:*` }, { uid: true })) || []).filter((u) => u > state.lastUid).sort((a, b) => a - b).slice(0, MAX_PER_POLL);
        const skipped: Record<string, number> = {};
        for (const uid of uids) {
          const fetched = await client.fetchOne(String(uid), { source: { maxLength: MAX_FETCH_BYTES } }, { uid: true });
          let reason: string | undefined;
          if (fetched && fetched.source) {
            try {
              const parsed = await simpleParser(fetched.source);
              if (await readReturned(orgId, fetched.source, parsed)) { stats.returned++; await MailboxStateModel.updateOne({ _id: state._id }, { lastUid: uid }); continue; }
              const r = await processInboundEmail(orgId, accountKey, cfg.address, parsed);
              if ('messageId' in r) stats.received++; else reason = r.skipped;
            } catch (err) {
              logger.warn({ err, orgId, uid }, 'Failed to process inbound email; skipping it');
              reason = 'read_error';
            }
          } else reason = 'not_found';
          if (reason) { stats.ignored++; skipped[reason] = (skipped[reason] ?? 0) + 1; }
          await MailboxStateModel.updateOne({ _id: state._id }, { lastUid: uid });
        }
        const inc: Record<string, number> = { received: stats.received, ignored: stats.ignored, returned: stats.returned };
        for (const [k, n] of Object.entries(skipped)) inc[`skippedBy.${k}`] = n;
        await MailboxStateModel.updateOne({ _id: state._id }, { lastPolledAt: new Date(), lastError: null, $inc: inc });
        stats.returned += await lookBackForReturned(orgId, client, state);
      } finally {
        lock.release();
      }
      await client.logout();
    } catch (err) {
      client.close();
      const e = err as { authenticationFailed?: boolean; responseText?: string; message: string };
      const message = e.authenticationFailed ? `Mailbox login failed: ${e.responseText ?? 'check the password'}` : `Mailbox: ${e.responseText ?? e.message}`;
      await MailboxStateModel.updateOne({ organizationId: orgId, accountKey }, { lastError: message, lastPolledAt: new Date() }, { upsert: true });
      await logIntegration(orgId, 'mailbox', 'poll', false, message);
      if (e.authenticationFailed) await markIntegrationError(orgId, 'mailbox', message, accountKey);
      return { ...stats, error: message };
    }
    return stats;
  } finally {
    await release();
  }
};

/** Repeatable job (every 30 seconds): fans out one poll job per connected mailbox. */
export const pollAllMailboxes = async () => {
  const boxes = await IntegrationModel.find({ provider: 'mailbox', status: 'connected' }).select('organizationId accountKey').lean();
  const slot = Math.floor(Date.now() / POLL_SLOT_MS);
  for (const b of boxes) {
    await enqueue(QUEUES.inbox, 'mailbox-poll', { organizationId: String(b.organizationId), accountKey: b.accountKey }, { idempotencyKey: `mbx-${b._id}-${slot}` });
  }
  return { mailboxes: boxes.length };
};

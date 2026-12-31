import type { ParsedMail } from 'mailparser';
import { MessageModel } from '../../conversations/message.model';
import { refreshCampaignStats } from '../../campaigns/campaigns.service';
import { processEmailWebhook } from '../tracking/email.webhooks';

/*
 * Returned emails. A mail server first accepts an email ("sent") and may refuse it later: it then mails a delivery report
 * to the sender. SMTP and support mailboxes have no webhooks, so these reports are the only way to know.
 */
export interface Bounce { messageIds: string[]; /** Our own ids, from the returned headers: also there when the provider changed the Message-ID (Gmail, Microsoft). */ ownIds: string[]; recipient?: string; /** The address itself is bad: never write to it again. */ hard: boolean; reason: string }

const BAD_ADDRESS = /user unknown|unknown user|no such (user|recipient|mailbox|person|address)|(does not|doesn't|not) exist|mailbox (unavailable|not found)|unrouteable|unroutable|nxdomain|(domain|host)( name)? not found|no mx|invalid (recipient|mailbox|address)|account .{0,40}(disabled|inactive)|recipient (not found|unknown)/i;
const REFUSED = /spam|blocked|block ?list|black ?list|policy|reputation|dmarc|dkim|spf|unsolicited|not authenticated|unauthenticated|suspicious|content rejected/i;
const FULL = /mailbox (is )?full|over ?quota|quota exceeded|out of storage|insufficient storage/i;

/** Everything readable in the report: its text, the status part and the returned headers. */
const allText = (raw: string, mail: ParsedMail) =>
  [mail.text ?? '', raw.slice(0, 200_000), ...(mail.attachments ?? []).filter((a) => /^(message|text)\//.test(a.contentType)).map((a) => a.content.toString('utf8').slice(0, 50_000))].join('\n').replace(/\r\n/g, '\n');

/** Reads a delivery report; null when the email is something else, or only says that delivery is delayed. */
export const parseBounce = (raw: string, mail: ParsedMail): Bounce | null => {
  const from = mail.from?.value?.[0]?.address?.toLowerCase() ?? '';
  const failedHeader = mail.headers.get('x-failed-recipients');
  const report = /^content-type:\s*multipart\/report\b[^]{0,300}?report-type="?delivery-status/im.test(raw.slice(0, 20_000));
  if (!report && !failedHeader && !/^(mailer-daemon|postmaster)@/.test(from)) return null;

  const text = allText(raw, mail).replace(/\n[ \t]+/g, ' '); // joins folded lines
  const field = (name: string) => text.match(new RegExp(`^${name}:\\s*(?:[\\w-]+;\\s*)?(.+)$`, 'im'))?.[1]?.trim();
  const action = field('Action')?.toLowerCase();
  if (action && !action.startsWith('failed')) return null;
  if (!action && /\b(delayed|will (be retried|keep trying|continue)|not yet been delivered|no action is required)\b/i.test(text)) return null;

  const own = mail.messageId;
  const messageIds = [...new Set([...text.matchAll(/^(?:x-original-)?message-id:\s*(<[^<>\s]+>)/gim)].map((m) => m[1]!)
    .concat(mail.inReplyTo ?? [], mail.references ?? []))].filter((id) => id !== own).slice(0, 20);
  const ownIds = [...new Set([...text.matchAll(/^x-aba-message-id:\s*([a-f0-9]{24})\b/gim)].map((m) => m[1]!.toLowerCase()))].slice(0, 5);
  if (!messageIds.length && !ownIds.length) return null;

  const recipient = (field('Final-Recipient') ?? field('Original-Recipient') ?? (typeof failedHeader === 'string' ? failedHeader.split(',')[0] : undefined))?.replace(/[<>]/g, '').trim().toLowerCase();
  // Without a status part (older mail servers) the server's answer is in the text, e.g. "550 5.1.1 No such user".
  const answer = (field('Diagnostic-Code') ?? text.match(/\b[45]\d\d[ -][^\n]{5,300}/)?.[0] ?? text.match(BAD_ADDRESS)?.[0] ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const status = field('Status')?.match(/[245]\.\d{1,3}\.\d{1,3}/)?.[0] ?? answer.match(/\b[45]\.\d{1,3}\.\d{1,3}\b/)?.[0] ?? '';
  // Refused for what we sent says nothing about the address, so it is checked first.
  const refused = /^5\.7\./.test(status) || REFUSED.test(answer);
  const full = !refused && (/\.2\.2$/.test(status) || FULL.test(answer));
  const hard = !refused && !full && (/^5\.1\.(0|1|2|3|10)$/.test(status) || status === '5.2.1' || BAD_ADDRESS.test(answer));
  const plain = refused ? 'The other mail server refused this email (spam filter or security rule)' : full ? 'The person\'s mailbox is full' : hard ? 'This email address does not exist' : 'The email could not be delivered';
  return { messageIds, ownIds, recipient, hard, reason: `${plain}.${answer ? ` Server answer: ${answer}` : ''}` };
};

/** Marks the returned message as failed. Only messages this organization sent are matched, by their Message-ID. */
export const applyBounce = async (orgId: string, b: Bounce, at = new Date()) => {
  const msg = await MessageModel.findOne({ organizationId: orgId, channel: 'email', direction: 'outbound', $or: [{ providerMessageId: { $in: b.messageIds.flatMap((id) => [`smtp:${id}`, `mailbox:${id}`]) } }, { _id: { $in: b.ownIds } }] }).select('providerMessageId status campaignId').lean();
  if (!msg) return { matched: false };
  if (msg.status !== 'failed') {
    await processEmailWebhook({ organizationId: orgId, provider: 'mailbox', events: [{ messageId: String(msg._id), kind: b.hard ? 'bounced' : 'returned', at: at.toISOString(), detail: b.reason }] });
    if (msg.campaignId) await refreshCampaignStats(String(msg.campaignId));
  }
  return { matched: true };
};

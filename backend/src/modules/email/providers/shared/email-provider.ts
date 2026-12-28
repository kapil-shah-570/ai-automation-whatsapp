import MailComposer from 'nodemailer/lib/mail-composer';
import { z } from 'zod';
import type { ProviderField } from '../../../integrations/provider-registry';

/** Shared by every email provider: the outgoing email, the error type, and the sender settings all of them have. */
/** Public mailbox providers: bulk email services (Resend, SES) cannot send from these. */
export const FREE_MAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'aol.com', 'proton.me', 'protonmail.com', 'yandex.com', 'gmx.com', 'zoho.com', 'mail.com']);

export interface OutgoingEmail { from: string; to: string; subject: string; html: string; text?: string; replyTo?: string; headers?: Record<string, string> }
export interface ProviderLimit {
  /** The provider asked us to slow down (HTTP 429, SMTP 421/454...): wait a little and try again, never "failed". */
  rateLimited?: boolean;
  /** The sender's daily/monthly allowance at the provider is used up: wait for the next day. */
  quotaExceeded?: boolean;
  /** How long the provider asked us to wait, when it said so. */
  retryAfterMs?: number;
}
export class EmailProviderError extends Error {
  constructor(message: string, public retryable: boolean, public authError = false, public limit: ProviderLimit = {}) { super(message); }
}
export type Creds = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Sender = (creds: Creds, config: Creds, mail: OutgoingEmail) => Promise<{ providerMessageId?: string }>;

export const senderConfig = z.object({
  fromEmail: z.email(), fromName: z.string().max(100).optional(), replyTo: z.email().optional().or(z.literal('')),
  /** Inbox placement: max sends per day (0/empty = no limit), warm-up ramp for new domains, DKIM selector for the DNS check. */
  dailyLimit: z.union([z.coerce.number().int().min(0).max(5_000_000), z.literal('')]).optional(),
  /** Bulk emails per hour (web hosts such as cPanel count per hour and refuse the rest). */
  hourlyLimit: z.union([z.coerce.number().int().min(0).max(1_000_000), z.literal('')]).optional(),
  warmup: z.union([z.boolean(), z.enum(['true', 'false', ''])]).optional(),
  warmupStartedAt: z.string().optional(),
  dkimSelector: z.string().max(63).regex(/^[a-zA-Z0-9._-]*$/, 'Letters, numbers, dots and dashes only').optional(),
  /** Emails per second from this sender (empty = the provider's safe default, see sendRateFor). */
  sendRatePerSecond: z.union([z.coerce.number().min(0.1).max(500), z.literal('')]).optional(),
}).passthrough();
export const senderFields: ProviderField[] = [
  { key: 'fromEmail', label: 'Send from (email address)', type: 'email', required: true, placeholder: 'hello@yourbusiness.com', hint: 'Must be an address or domain you verified with this provider' },
  { key: 'fromName', label: 'Sender name', placeholder: 'Your Business' },
  { key: 'replyTo', label: 'Replies go to (optional)', type: 'email', advanced: true, hint: 'Leave empty to receive replies at the "send from" address' },
  { key: 'warmup', label: 'Warm up this address (new domain or new sender)', type: 'toggle', advanced: true, hint: 'Starts at 50 emails a day and grows daily to 50,000 over about 3 weeks. Extra emails wait for the next day automatically. Recommended for the first month.' },
  { key: 'dailyLimit', label: 'Daily sending limit', type: 'number', advanced: true, placeholder: 'No limit', hint: 'Bulk emails above this number wait until tomorrow. Replies to customers are never held back.' },
  { key: 'hourlyLimit', label: 'Hourly sending limit', type: 'number', advanced: true, placeholder: 'No limit', hint: 'Bulk emails are spread out evenly so they stay under this number. Web hosting (cPanel) often allows 100 to 500 an hour.' },
  { key: 'sendRatePerSecond', label: 'Emails per second', type: 'number', advanced: true, placeholder: 'Automatic', hint: 'How fast bulk emails leave this sender. Automatic: Resend 2/s, Amazon SES 10/s, mailboxes 1/s. Raise only if your provider allows more (e.g. a paid Resend plan or a higher SES rate).' },
  { key: 'dkimSelector', label: 'DKIM selector (for the inbox check)', advanced: true, placeholder: 'e.g. google, s1, resend', hint: 'Only needed if the inbox check cannot find your DKIM key' },
];

export const buildRaw = (m: OutgoingEmail) =>
  new Promise<Buffer>((resolve, reject) => new MailComposer({ from: m.from, to: m.to, subject: m.subject, html: m.html, text: m.text, replyTo: m.replyTo, headers: m.headers }).compile().build((err, msg) => (err ? reject(err) : resolve(msg))));

/** Retry-After as seconds or an HTTP date, in ms. */
export const retryAfterMs = (h?: Headers | null) => {
  const v = h?.get?.('retry-after');
  if (!v) return undefined;
  const n = Number(v);
  if (Number.isFinite(n)) return Math.max(0, n * 1000);
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : Math.max(0, t - Date.now());
};
const QUOTA_WORDS = /quota|daily|monthly|max(imum)? send|sending limit/i;
export const statusError = (provider: string, status: number, msg: string, headers?: Headers | null, errName?: string) => {
  const text = `${errName ?? ''} ${msg}`;
  // SES returns 400/429 "LimitExceeded"/"Throttling"/"Daily message quota exceeded"; Resend 429 rate_limit_exceeded / daily_quota_exceeded.
  const limited = status === 429 || /throttl|rate.?limit|too many requests|limitexceeded|toomanyrequests/i.test(text);
  const quotaExceeded = limited && QUOTA_WORDS.test(text) && !/rate.?limit/i.test(text);
  return new EmailProviderError(`${provider}: ${msg}`, status >= 500 || limited, status === 401 || status === 403,
    limited ? { rateLimited: !quotaExceeded, quotaExceeded, retryAfterMs: retryAfterMs(headers) } : {});
};

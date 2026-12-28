import crypto from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';

/**
 * Reused, pooled SMTP connections: one small pool per sender account.
 *
 * Before this, every email opened its own connection (DNS + TCP + TLS + login). With 10 parallel workers that is
 * 10 logins at once to the same mailbox, and Gmail, Hostinger, Zoho, Titan, Outlook answer with
 * "421 too many connections" / "454 too many login attempts" or a temporary block, so bulk sends stalled or failed.
 * A pool keeps a few logged-in connections open and sends many emails over each.
 */
export interface SmtpSettings { host: string; port: number; secure: boolean; user?: string; pass?: string }

/** Most mailbox hosts allow 2–5 parallel connections per account; 3 is accepted everywhere we tested. */
const MAX_CONNECTIONS = 3;
/** Reconnect after this many messages: some hosts drop a connection after ~100. */
const MAX_MESSAGES = 100;
/** Close a pool nobody used for this long. */
const IDLE_MS = 5 * 60_000;

const pools = new Map<string, { transport: Transporter; timer: NodeJS.Timeout }>();

/** The password is part of the key (hashed), so a changed password gets a fresh pool. */
const keyOf = (s: SmtpSettings) =>
  crypto.createHash('sha256').update([s.host, s.port, s.secure, s.user ?? '', s.pass ?? ''].join('\u0000')).digest('hex');

const scheduleIdleClose = (key: string) => setTimeout(() => {
  const p = pools.get(key);
  if (!p) return;
  pools.delete(key);
  p.transport.close();
}, IDLE_MS).unref();

/** A non-pooled transport, for one-off checks ("Save & test"). */
export const smtpSingle = (s: SmtpSettings) => nodemailer.createTransport({
  host: s.host, port: s.port, secure: s.secure, auth: s.pass ? { user: s.user, pass: s.pass } : undefined,
  connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
});

export const pooledSmtp = (s: SmtpSettings): Transporter => {
  const key = keyOf(s);
  const existing = pools.get(key);
  if (existing) {
    clearTimeout(existing.timer);
    existing.timer = scheduleIdleClose(key);
    return existing.transport;
  }
  const transport = nodemailer.createTransport({
    pool: true, maxConnections: MAX_CONNECTIONS, maxMessages: MAX_MESSAGES,
    host: s.host, port: s.port, secure: s.secure, auth: s.pass ? { user: s.user, pass: s.pass } : undefined,
    // socketTimeout stays under the 60 s job timeout, so a stuck connection fails cleanly instead of the job timing out
    // while the email may still go out (which caused duplicates on retry).
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 45_000,
  });
  transport.on('error', () => dropSmtpPool(s));
  pools.set(key, { transport, timer: scheduleIdleClose(key) });
  return transport;
};

/** Forget a pool (after a login failure, so the next try reconnects with fresh settings). */
export const dropSmtpPool = (s: SmtpSettings) => {
  const key = keyOf(s);
  const p = pools.get(key);
  if (!p) return;
  clearTimeout(p.timer);
  pools.delete(key);
  p.transport.close();
};

export const closeSmtpPools = () => {
  for (const [key, p] of pools) { clearTimeout(p.timer); p.transport.close(); pools.delete(key); }
};

/** Words SMTP servers use when the sender hit a sending limit (as opposed to a bad address). */
const QUOTA_RE = /quota|limit exceeded|sending limit|daily (user )?sending|too many (messages|emails|recipients)|rate limit|5\.4\.5|4\.7\.28|throttl/i;
/** cPanel/Exim: "Domain x has exceeded the max emails per hour (201/200) allowed". Passes within the hour. */
const HOURLY_RE = /max (emails|defers and failures|messages|recipients)[^.]{0,20} per hour|(hourly|per.hour) (sending )?(limit|quota)|(limit|quota)[^.]{0,20}per hour/i;
/** The recipient's own mailbox is full: that says nothing about the sender's allowance. */
const RECIPIENT_FULL_RE = /mailbox (is )?full|(mailbox|recipient|user|account)[^.]{0,60}(over ?quota|quota (is )?(exceeded|full))/i;
const CONN_LIMIT_RE = /too many (concurrent |simultaneous )?(connections|login|sessions)|try again later/i;

export interface SmtpErrorInfo { retryable: boolean; authError: boolean; rateLimited: boolean; quotaExceeded: boolean; message: string }

/**
 * Sorts an SMTP failure: 4xx = try again, 5xx = permanent (bad address, rejected), except sending-limit replies
 * ("550 5.4.5 Daily user sending limit exceeded") which mean "wait", not "this email can never go".
 */
export const classifySmtpError = (e: unknown): SmtpErrorInfo => {
  const err = e as { responseCode?: number; message?: string; code?: string; response?: string };
  const code = err.responseCode ?? 0;
  const text = `${err.message ?? ''} ${err.response ?? ''}`;
  const authError = code === 535 || code === 534 || err.code === 'EAUTH';
  const hourly = HOURLY_RE.test(text);
  const recipientFull = RECIPIENT_FULL_RE.test(text) && !/daily|sending|submission/i.test(text);
  const quotaExceeded = !hourly && !recipientFull && QUOTA_RE.test(text) && /daily|quota|5\.4\.5/i.test(text);
  const rateLimited = !quotaExceeded && !recipientFull && (hourly || code === 421 || code === 450 || code === 451 || code === 452 || code === 454 || QUOTA_RE.test(text) || CONN_LIMIT_RE.test(text));
  const network = code === 0 && ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNRESET', 'EPIPE'].includes(err.code ?? '');
  const retryable = !authError && (network || rateLimited || quotaExceeded || (code >= 400 && code < 500));
  return { retryable, authError, rateLimited, quotaExceeded, message: err.message ?? 'SMTP error' };
};

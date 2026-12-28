import { pushBack, reserveSlot } from '../../../common/utils/send-pacing';
import { FREE_MAIL_DOMAINS } from '../providers/email.providers';

/**
 * Per-sender pacing: how many emails per second one sender account may hand to its provider.
 *
 * The email queue had one global limit (20/s for every organization and every provider together). That is far
 * above what most senders accept: Resend allows 2 requests/s on its standard plans, a new SES account 1–14/s,
 * a Gmail/Outlook mailbox about 1/s before it starts refusing. Everything above was answered with 429 / 421,
 * retried 5 times within ~2.5 minutes and then marked failed, so big sends "did not go".
 * Pacing each sender to what its provider accepts keeps the emails flowing instead.
 */
export const sendRateFor = (provider: string, cfg: Record<string, unknown>): number => {
  const perSecond = ratePerSecond(provider, cfg);
  const hourly = Number(cfg.hourlyLimit);
  return Number.isFinite(hourly) && hourly > 0 ? Math.min(perSecond, hourly / 3600) : perSecond;
};

const ratePerSecond = (provider: string, cfg: Record<string, unknown>): number => {
  const set = Number(cfg.sendRatePerSecond);
  if (Number.isFinite(set) && set > 0) return set;
  if (provider === 'resend') return 2;
  if (provider === 'ses') return 10;
  if (provider === 'microsoft' || /office365/i.test(String(cfg.host ?? ''))) return 0.5; // Microsoft allows 30 a minute per mailbox
  const from = String(cfg.fromEmail ?? cfg.address ?? '').toLowerCase();
  // Personal mailboxes (gmail.com…) get flagged for bursts sooner than business mailboxes.
  return FREE_MAIL_DOMAINS.has(from.split('@')[1] ?? '') ? 0.5 : 1;
};

const keyOf = (orgId: string, provider: string, accountKey: string) => `email-rate:${orgId}:${provider}:${accountKey}`;

/** Reserves the next send slot for a sender. Returns 0 to send now, or the ms to wait before trying again. */
export const reserveSendSlot = (orgId: string, provider: string, accountKey: string, ratePerSecond: number, now = Date.now()) =>
  reserveSlot(keyOf(orgId, provider, accountKey), ratePerSecond, now);

/** Slows a sender down after its provider said "too many": the next slot starts after `ms`. */
export const pushBackSender = (orgId: string, provider: string, accountKey: string, ms: number, now = Date.now()) =>
  pushBack(keyOf(orgId, provider, accountKey), ms, now);

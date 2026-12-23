import { redis, cacheGetOrSet } from '../../database/redis';
import { pushBack, reserveSlot } from '../../common/utils/send-pacing';
import { getIntegration } from '../integrations/integrations.service';
import { waClient, type WaConfig, type WaCredentials } from './whatsapp.client';

/**
 * WhatsApp sending limits, enforced before Meta refuses:
 *
 * 1. Messaging limit (tier): how many *different people* a number may start conversations with (template messages
 *    outside the 24-hour window) in any rolling 24 hours: 250, 1K, 10K, 100K or unlimited. Meta raises it as you send
 *    good-quality messages. Above it, Meta rejects the messages, so a 5,000-contact campaign on a 1K number used to
 *    fail for 4,000 people. Now the extra messages wait until the rolling window has room again.
 * 2. Throughput: messages per second per number (Meta allows ~80/s by default). Bulk sends are paced below it, so
 *    replies to customers always have room.
 * Replies inside the 24-hour window are not limited by the tier.
 */

/** Meta's tier names → people per rolling 24 hours (null = unlimited). */
export const TIER_LIMITS: Record<string, number | null> = {
  TIER_50: 50, TIER_250: 250, TIER_1K: 1_000, TIER_2K: 2_000, TIER_10K: 10_000, TIER_100K: 100_000, TIER_UNLIMITED: null,
};
export const tierLimit = (tier?: string | null) => (tier && tier in TIER_LIMITS ? TIER_LIMITS[tier]! : null);

const DAY_MS = 24 * 3_600_000;

/** The number's current tier from Meta (cached 10 min). null when Meta does not say or cannot be reached. */
export const messagingTier = (orgId: string) => cacheGetOrSet(`wa-tier:${orgId}`, 600, async () => {
  try {
    const integ = await getIntegration<WaCredentials, WaConfig>(orgId, 'whatsapp');
    return (await waClient.getPhoneNumber(integ.credentials, integ.config)).messaging_limit_tier ?? null;
  } catch { return null; }
});

/** People per rolling 24 h for this number: the limit set on the connection if lower, else Meta's tier. */
export const dailyContactLimit = async (orgId: string, cfg: { dailyLimit?: unknown }) => {
  const tier = await messagingTier(orgId);
  const fromTier = tierLimit(tier);
  const set = Number(cfg.dailyLimit);
  const own = Number.isFinite(set) && set > 0 ? Math.floor(set) : null;
  const limit = own !== null && (fromTier === null || own < fromTier) ? own : fromTier;
  return { tier, limit };
};

const usedKey = (orgId: string) => `wa-tier-used:${orgId}`;

/**
 * Reserves room for starting a conversation with one person. Returns 0 to send now, or the ms until the rolling
 * window has room. Someone already messaged in the last 24 hours does not count again.
 */
export const reserveContact = async (orgId: string, customerId: string, limit: number | null, now = Date.now()) => {
  if (limit === null) return 0;
  const res = await redis().eval(
    `redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', tonumber(ARGV[1]) - tonumber(ARGV[3]))
     if redis.call('ZSCORE', KEYS[1], ARGV[2]) then return 0 end
     if redis.call('ZCARD', KEYS[1]) < tonumber(ARGV[4]) then
       redis.call('ZADD', KEYS[1], ARGV[1], ARGV[2])
       redis.call('PEXPIRE', KEYS[1], ARGV[3])
       return 0
     end
     local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
     return math.max(1000, tonumber(oldest[2]) + tonumber(ARGV[3]) - tonumber(ARGV[1]))`,
    1, usedKey(orgId), String(now), customerId, String(DAY_MS), String(limit),
  );
  return Number(res) || 0;
};

/** Gives the room back when the message did not go out after all. */
export const releaseContact = (orgId: string, customerId: string) => redis().zrem(usedKey(orgId), customerId);

/** People reached in the last 24 hours (for the campaign estimate). */
export const contactsUsed = async (orgId: string, now = Date.now()) => {
  await redis().zremrangebyscore(usedKey(orgId), '-inf', now - DAY_MS);
  return redis().zcard(usedKey(orgId));
};

/** Bulk messages per second from one number. Meta allows ~80/s by default; staying lower keeps room for replies. */
export const waSendRate = (cfg: { sendRatePerSecond?: unknown }) => {
  const set = Number(cfg.sendRatePerSecond);
  return Number.isFinite(set) && set > 0 ? set : 20;
};

const rateKey = (orgId: string) => `wa-rate:${orgId}`;
export const reserveWaSlot = (orgId: string, rate: number) => reserveSlot(rateKey(orgId), rate);
export const pushBackWa = (orgId: string, ms: number) => pushBack(rateKey(orgId), ms);

/**
 * Meta errors that mean "wait", not "this message can never go": how long to wait and whether the whole number
 * should slow down (or only messages to this one person).
 * https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes
 */
export const waLimitBackoff = (code: number | undefined, attempt: number): { ms: number; wholeNumber: boolean } | null => {
  const grow = (base: number, max: number) => Math.min(max, base * 2 ** Math.min(attempt, 6));
  switch (code) {
    case 130429: return { ms: grow(2_000, 60_000), wholeNumber: true }; // throughput: too many messages per second
    case 4: case 80007: return { ms: grow(60_000, 15 * 60_000), wholeNumber: true }; // app / WhatsApp account rate limit
    case 131048: return { ms: grow(30 * 60_000, 6 * 3_600_000), wholeNumber: true }; // spam rate limit: too many failed/blocked
    case 131056: return { ms: grow(60_000, 30 * 60_000), wholeNumber: false }; // too many messages to this one person
    default: return null;
  }
};

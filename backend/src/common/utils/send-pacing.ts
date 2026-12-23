import { redis } from '../../database/redis';

/**
 * Even pacing of sends for one sender (an email account, a WhatsApp number), shared by every worker process via Redis.
 * Each send books its own future slot, 1/rate seconds after the previous one, so many waiting sends leave one after
 * another instead of all retrying at the same moment.
 */

/** Books the next slot for `key`. Returns 0 to send now, or the ms to wait until the booked slot. */
export const reserveSlot = async (key: string, ratePerSecond: number, now = Date.now()) => {
  const spacing = Math.max(1, Math.floor(1000 / ratePerSecond));
  // Atomically: slot = max(next free time, now); the next free time moves one spacing past it; return the wait.
  const res = await redis().eval(
    `local slot = math.max(tonumber(redis.call('GET', KEYS[1]) or '0'), tonumber(ARGV[1]))
     local nextFree = slot + tonumber(ARGV[2])
     redis.call('SET', KEYS[1], nextFree, 'PX', math.max(60000, nextFree - tonumber(ARGV[1]) + 60000))
     return slot - tonumber(ARGV[1])`,
    1, key, String(now), String(spacing),
  );
  return Number(res) || 0;
};

/** Slows a sender down after its provider said "too many": no slot before now + `ms`. Never moves it earlier. */
export const pushBack = async (key: string, ms: number, now = Date.now()) => {
  await redis().eval(
    `if tonumber(redis.call('GET', KEYS[1]) or '0') < tonumber(ARGV[1]) then redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2]) end return 1`,
    1, key, String(now + ms), String(Math.max(60_000, ms + 60_000)),
  );
};

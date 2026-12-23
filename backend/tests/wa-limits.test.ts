import { describe, expect, it } from 'vitest';
import { contactsUsed, releaseContact, reserveContact, tierLimit, waLimitBackoff, waSendRate } from '../src/modules/whatsapp/wa-limits';
import { uniq } from './helpers';

describe('whatsapp sending limits', () => {
  it('maps Meta tiers to people per day', () => {
    expect(tierLimit('TIER_1K')).toBe(1000);
    expect(tierLimit('TIER_10K')).toBe(10_000);
    expect(tierLimit('TIER_UNLIMITED')).toBeNull();
    expect(tierLimit(undefined)).toBeNull();
    expect(waSendRate({})).toBe(20);
    expect(waSendRate({ sendRatePerSecond: 50 })).toBe(50);
  });

  it('counts each person once per rolling 24 hours and holds the rest until there is room', async () => {
    const org = `org${uniq()}`;
    const now = Date.now();
    expect(await reserveContact(org, 'a', 2, now)).toBe(0);
    expect(await reserveContact(org, 'b', 2, now + 1000)).toBe(0);
    expect(await reserveContact(org, 'a', 2, now + 2000)).toBe(0); // already messaged today: does not count again
    const wait = await reserveContact(org, 'c', 2, now + 3000);
    expect(wait).toBeGreaterThan(23 * 3_600_000); // room again when "a" leaves the window
    expect(await contactsUsed(org, now + 3000)).toBe(2);
    await releaseContact(org, 'b'); // the message to "b" failed: room is given back
    expect(await reserveContact(org, 'c', 2, now + 4000)).toBe(0);
    expect(await reserveContact(org, 'x', null, now)).toBe(0); // unlimited
  });

  it('knows which Meta errors mean "wait"', () => {
    expect(waLimitBackoff(130429, 0)).toEqual({ ms: 2000, wholeNumber: true });
    expect(waLimitBackoff(131056, 0)?.wholeNumber).toBe(false);
    expect(waLimitBackoff(131048, 0)!.ms).toBeGreaterThanOrEqual(30 * 60_000);
    expect(waLimitBackoff(131026, 0)).toBeNull(); // not on WhatsApp: a real failure
    expect(waLimitBackoff(130429, 10)!.ms).toBeLessThanOrEqual(60_000);
  });
});

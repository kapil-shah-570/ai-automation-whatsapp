import { describe, expect, it } from 'vitest';
import { bestSender, senderRank } from '../src/modules/email/sending/sender';

const d = (provider: string, from: string, day: number) => ({ provider, accountKey: from, config: { fromEmail: from }, createdAt: new Date(2026, 11, day) });

describe('default email sender', () => {
  it('prefers your own domain on a sending service, and a personal Gmail last (not simply the oldest)', () => {
    const gmailSmtp = d('smtp', 'me@gmail.com', 1);
    const domainSmtp = d('smtp', 'info@shop.test', 3);
    const resend = d('resend', 'info@shop.test', 5);
    expect(bestSender([gmailSmtp, domainSmtp, resend])).toBe(resend);
    expect(bestSender([gmailSmtp, domainSmtp])).toBe(domainSmtp);
    expect(bestSender([gmailSmtp])).toBe(gmailSmtp);
    expect(senderRank(gmailSmtp)).toBeGreaterThanOrEqual(20);
    // Equal senders: the one connected first.
    const older = d('resend', 'a@shop.test', 1);
    expect(bestSender([resend, older])).toBe(older);
    expect(bestSender([])).toBeUndefined();
  });
});

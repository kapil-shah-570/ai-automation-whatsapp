import { describe, expect, it } from 'vitest';
import { classifySmtpError } from '../src/modules/email/providers/smtp';
import { pushBackSender, reserveSendSlot, sendRateFor } from '../src/modules/email/sending/send-rate';
import { retryAfterMs } from '../src/modules/email/providers/email.providers';
import { uniq } from './helpers';

describe('email pacing', () => {
  it('uses safe per-provider speeds unless the sender sets one', () => {
    expect(sendRateFor('resend', {})).toBe(2);
    expect(sendRateFor('ses', {})).toBe(10);
    expect(sendRateFor('smtp', { fromEmail: 'me@gmail.com' })).toBe(0.5);
    expect(sendRateFor('smtp', { fromEmail: 'info@shop.test' })).toBe(1);
    expect(sendRateFor('resend', { sendRatePerSecond: 8 })).toBe(8);
  });

  it('books evenly spaced send slots per sender', async () => {
    const org = `org${uniq()}`;
    const now = Date.now();
    const waits = [];
    for (let i = 0; i < 4; i++) waits.push(await reserveSendSlot(org, 'resend', 'a@x.dev', 2, now));
    expect(waits).toEqual([0, 500, 1000, 1500]);
    // Another sender is not slowed down.
    expect(await reserveSendSlot(org, 'resend', 'b@x.dev', 2, now)).toBe(0);
    await pushBackSender(org, 'resend', 'b@x.dev', 30_000, now);
    expect(await reserveSendSlot(org, 'resend', 'b@x.dev', 2, now)).toBe(30_000);
  });

  it('sorts SMTP failures into retry, wait for tomorrow, and permanent', () => {
    expect(classifySmtpError({ responseCode: 550, message: '550 5.4.5 Daily user sending limit exceeded' })).toMatchObject({ quotaExceeded: true, retryable: true });
    expect(classifySmtpError({ responseCode: 421, message: '421 4.7.0 Too many concurrent SMTP connections' })).toMatchObject({ rateLimited: true, retryable: true });
    expect(classifySmtpError({ responseCode: 454, message: '454 4.7.0 Too many login attempts, please try again later' })).toMatchObject({ rateLimited: true, authError: false });
    expect(classifySmtpError({ responseCode: 550, message: '550 5.1.1 The email account does not exist' })).toMatchObject({ retryable: false, rateLimited: false, quotaExceeded: false });
    expect(classifySmtpError({ responseCode: 535, code: 'EAUTH', message: 'Invalid login' })).toMatchObject({ authError: true, retryable: false });
    expect(classifySmtpError({ code: 'ECONNRESET', message: 'socket hang up' })).toMatchObject({ retryable: true });
  });

  it('reads Retry-After headers', () => {
    expect(retryAfterMs(new Headers({ 'retry-after': '3' }))).toBe(3000);
    expect(retryAfterMs(new Headers())).toBeUndefined();
  });
});

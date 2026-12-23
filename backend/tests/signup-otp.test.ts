import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, uniq, PASSWORD, TEST_CODE, testPhone } from './helpers';
import { PendingSignupModel } from '../src/modules/auth/pending-signup.model';
import { signupCodeHash } from '../src/modules/auth/auth.service';
import { UserModel } from '../src/modules/users/user.model';
import { signupPhone } from '../src/modules/auth/auth.validators';

const form = (over: Record<string, unknown> = {}) => ({
  organizationName: 'OTP Co', fullName: 'Otp User', email: `otp${uniq()}@t.dev`,
  phone: testPhone(), password: PASSWORD, confirmPassword: PASSWORD, ...over,
});
const start = (body: Record<string, unknown>) => request(app).post('/api/v1/auth/register').send(body);
const verify = (signupToken: string, code: string) => request(app).post('/api/v1/auth/register/verify').send({ signupToken, code });
const knownCode = (email: string) => PendingSignupModel.updateOne({ email }, { codeHash: signupCodeHash(email, TEST_CODE) });

describe('signup with email code', () => {
  it('rejects mismatched passwords and bad phone numbers', async () => {
    const a = await start(form({ confirmPassword: 'OtherPass1234' }));
    expect(a.status).toBe(400);
    expect(JSON.stringify(a.body)).toMatch(/Passwords do not match/);
    const b = await start(form({ phone: '12' }));
    expect(b.status).toBe(400);
    const c = await start(form({ phone: 'not a number at all' }));
    expect(c.status).toBe(400);
  });

  it('reads numbers typed without a country code', () => {
    expect(signupPhone('9812345678', 'NP')).toBe('+9779812345678');
    expect(signupPhone('98-1234-5678', 'NP')).toBe('+9779812345678');
    expect(signupPhone('977 9812345678', 'NP')).toBe('+9779812345678');
    expect(signupPhone('+91 98765 43210', 'NP')).toBe('+919876543210');
    expect(signupPhone('9812345678')).toBe('+9779812345678');
    expect(signupPhone('12345', 'NP')).toBeNull();
  });

  it('creates no account until the code is verified, then a verified one with the phone', async () => {
    const body = form({ phone: '+977 981-2345678' });
    const res = await start(body);
    expect(res.status).toBe(202);
    expect(res.body.data.signupToken).toBeTruthy();
    expect(res.body.data).not.toHaveProperty('code');
    expect(await UserModel.countDocuments({ email: body.email })).toBe(0);

    await knownCode(body.email as string);
    const ok = await verify(res.body.data.signupToken, TEST_CODE);
    expect(ok.status).toBe(201);
    expect(ok.body.data.accessToken).toBeTruthy();
    const user = await UserModel.findOne({ email: body.email }).lean();
    expect(user?.emailVerified).toBe(true);
    expect((user as { phone?: string }).phone).toBe('+9779812345678');

    // The code is single use, and the email is now taken.
    expect((await verify(res.body.data.signupToken, TEST_CODE)).status).toBeGreaterThanOrEqual(400);
    expect((await start(form({ email: body.email }))).status).toBe(409);
  });

  it('counts wrong codes and locks after five', async () => {
    const body = form();
    const res = await start(body);
    await knownCode(body.email as string);
    for (let i = 0; i < 5; i++) {
      const bad = await verify(res.body.data.signupToken, '000000');
      expect(bad.status).toBe(400);
    }
    const locked = await verify(res.body.data.signupToken, TEST_CODE);
    expect(locked.status).toBeGreaterThanOrEqual(400);
    expect(await UserModel.countDocuments({ email: body.email })).toBe(0);
  });

  it('makes people wait before resending, and a restart gives a new token', async () => {
    const body = form();
    const res = await start(body);
    const again = await request(app).post('/api/v1/auth/register/resend').send({ signupToken: res.body.data.signupToken });
    expect(again.status).toBe(429);
    expect((await start(body)).status).toBe(429);

    await PendingSignupModel.updateOne({ email: body.email }, { lastSentAt: new Date(Date.now() - 120_000) });
    const resent = await request(app).post('/api/v1/auth/register/resend').send({ signupToken: res.body.data.signupToken });
    expect(resent.status).toBe(200);

    // Someone restarting the signup for this email gets a new token; the old one stops working.
    await PendingSignupModel.updateOne({ email: body.email }, { lastSentAt: new Date(Date.now() - 120_000) });
    const restart = await start(body);
    expect(restart.status).toBe(202);
    await knownCode(body.email as string);
    expect((await verify(res.body.data.signupToken, TEST_CODE)).status).toBeGreaterThanOrEqual(400);
    expect((await verify(restart.body.data.signupToken, TEST_CODE)).status).toBe(201);
  });
});

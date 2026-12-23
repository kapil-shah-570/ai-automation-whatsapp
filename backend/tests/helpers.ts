import request from 'supertest';
import { createApp } from '../src/app';
import { PendingSignupModel } from '../src/modules/auth/pending-signup.model';
import { signupCodeHash } from '../src/modules/auth/auth.service';

export const app = createApp();
let n = 0;
export const uniq = () => `${Date.now()}${++n}${Math.floor(Math.random() * 1000)}`;
export const PASSWORD = 'StrongPass123';

/** A valid mobile number for signups (E.164). */
export const testPhone = () => `+97798${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
export const TEST_CODE = '424242';

/**
 * Signs up like a person does: form → code by email → verify. The emailed code is replaced with a known one,
 * because tests cannot read the inbox.
 */
export const registerOrg = async (overrides: Partial<{ organizationName: string; email: string; fullName: string; phone: string }> = {}) => {
  const id = uniq();
  const email = (overrides.email ?? `admin${id}@test.dev`).toLowerCase();
  const start = await request(app)
    .post('/api/v1/auth/register')
    .send({ organizationName: `Org ${id}`, fullName: 'Admin User', email, phone: testPhone(), password: PASSWORD, confirmPassword: PASSWORD, ...overrides });
  if (start.status !== 202) throw new Error(`register failed: ${start.status} ${JSON.stringify(start.body)}`);
  await PendingSignupModel.updateOne({ email }, { codeHash: signupCodeHash(email, TEST_CODE) });
  const res = await request(app).post('/api/v1/auth/register/verify').send({ signupToken: start.body.data.signupToken, code: TEST_CODE });
  if (res.status !== 201) throw new Error(`signup verify failed: ${res.status} ${JSON.stringify(res.body)}`);
  const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  return { token: res.body.data.accessToken as string, user: res.body.data.user, cookie, signupToken: start.body.data.signupToken as string };
};

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

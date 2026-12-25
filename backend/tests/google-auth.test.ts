import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app, auth, PASSWORD, registerOrg, testPhone, uniq } from './helpers';
import { env } from '../src/config/env';
import { UserModel } from '../src/modules/users/user.model';
import { safeNext } from '../src/modules/auth/google.controller';

const API = '/api/v1/auth';
type Res = request.Response;
const cookies = (r: Res) => ([] as string[]).concat(r.headers['set-cookie'] ?? []);
const pick = (r: Res, name: string) => cookies(r).find((c) => c.startsWith(`${name}=`) && !c.startsWith(`${name}=;`))?.split(';')[0];
const reason = (r: Res) => new URL(r.headers.location!).searchParams.get('google_error');

/** Goes to Google and back. Google's token endpoint is faked; `claims` changes what it says. */
const viaGoogle = async (claims: Record<string, unknown> = {}, opts: { state?: string; next?: string; noCookie?: boolean } = {}) => {
  const start = await request(app).get(`${API}/google`).query(opts.next ? { next: opts.next } : {});
  const to = new URL(start.headers.location!);
  const id = uniq();
  const idToken = jwt.sign({
    iss: 'https://accounts.google.com', aud: env.GOOGLE_CLIENT_ID, sub: `g${id}`, email: `g${id}@gmail.com`, email_verified: true, name: 'Gita Google',
    nonce: to.searchParams.get('nonce'), exp: Math.floor(Date.now() / 1000) + 600, ...claims,
  }, 'google-signs-this');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id_token: idToken }), { status: 200 })));
  return request(app).get(`${API}/google/callback`).set('Cookie', opts.noCookie ? '' : pick(start, 'aba_g')!)
    .query({ code: 'code', state: opts.state ?? to.searchParams.get('state')! });
};
const complete = (r: Res, body: Record<string, unknown> = {}) =>
  request(app).post(`${API}/google/complete`).set('Cookie', pick(r, 'aba_gs') ?? '').send({ organizationName: 'Google Co', fullName: 'Gita Google', phone: testPhone(), ...body });

beforeEach(() => { Object.assign(env, { GOOGLE_CLIENT_ID: 'client-id', GOOGLE_CLIENT_SECRET: 'client-secret' }); });
afterEach(() => { vi.unstubAllGlobals(); Object.assign(env, { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' }); });

describe('continue with Google', () => {
  it('is hidden and refused until it is configured', async () => {
    expect((await request(app).get(`${API}/providers`)).body.data).toEqual({ google: true });
    Object.assign(env, { GOOGLE_CLIENT_SECRET: '' });
    expect((await request(app).get(`${API}/providers`)).body.data).toEqual({ google: false });
    expect(reason(await request(app).get(`${API}/google`))).toBe('not_configured');
  });

  it('signs up a new person after they give organization and phone, then signs them in directly', async () => {
    const sub = `g${uniq()}`;
    const email = `${sub}@gmail.com`;
    const back = await viaGoogle({ sub, email });
    expect(back.headers.location).toMatch(/\/register\/google$/);
    expect(await UserModel.countDocuments({ email })).toBe(0);
    const pending = await request(app).get(`${API}/google/pending`).set('Cookie', pick(back, 'aba_gs')!);
    expect(pending.body.data).toEqual({ email, fullName: 'Gita Google' });

    expect((await complete(back, { phone: '12' })).status).toBe(400);
    // The email always comes from Google, whatever the form says.
    const done = await complete(back, { email: 'someone@else.dev' });
    expect(done.status).toBe(201);
    expect(done.body.data.user).toMatchObject({ email, role: 'org_admin', emailVerified: true, signupMethod: 'google' });
    expect(pick(done, 'aba_rt')).toBeTruthy();
    expect((await complete(back)).status).toBe(409);

    const again = await viaGoogle({ sub, email }, { next: '/customers' });
    expect(again.headers.location).toBe('http://localhost:3000/customers');
    const refreshed = await request(app).post(`${API}/refresh`).set('Cookie', pick(again, 'aba_rt')!);
    expect(refreshed.body.data.user.email).toBe(email);

    // No password yet: password login fails and the change form explains why.
    expect((await request(app).post(`${API}/login`).send({ email, password: PASSWORD })).status).toBe(401);
    const change = await request(app).post(`${API}/change-password`).set(auth(done.body.data.accessToken)).send({ currentPassword: 'x', newPassword: PASSWORD });
    expect(change.status).toBe(400);
    expect(change.body.error.message).toMatch(/Google/);
  });

  it('links a verified account and keeps its password', async () => {
    const email = `link${uniq()}@gmail.com`;
    await registerOrg({ email });
    const r = await viaGoogle({ email });
    expect(pick(r, 'aba_rt')).toBeTruthy();
    expect((await request(app).post(`${API}/login`).send({ email, password: PASSWORD })).status).toBe(200);
    // A different Google account claiming the same email does not get in.
    expect(reason(await viaGoogle({ email }))).toBe('use_password');
  });

  it('removes the password and sessions of an account whose email was never verified', async () => {
    const email = `squat${uniq()}@gmail.com`;
    const squatter = await registerOrg({ email });
    await UserModel.updateOne({ email }, { emailVerified: false });
    await new Promise((r) => setTimeout(r, 1100)); // token times are whole seconds
    expect(pick(await viaGoogle({ email }), 'aba_rt')).toBeTruthy();
    expect((await request(app).post(`${API}/login`).send({ email, password: PASSWORD })).status).toBe(401);
    expect((await request(app).get(`${API}/me`).set(auth(squatter.token))).status).toBe(401);
    expect((await request(app).post(`${API}/refresh`).set('Cookie', squatter.cookie)).status).toBe(401);
  });

  it('refuses unsafe or blocked sign-ins', async () => {
    const other = `own${uniq()}@company.dev`;
    await registerOrg({ email: other });
    expect(reason(await viaGoogle({ email: other }))).toBe('use_password'); // Google does not run this mailbox
    expect(reason(await viaGoogle({ email_verified: false }))).toBe('unverified');
    expect(reason(await viaGoogle({ nonce: 'other' }))).toBe('failed');
    expect(reason(await viaGoogle({ aud: 'another-app' }))).toBe('failed');
    expect(reason(await viaGoogle({ exp: 1000 }))).toBe('failed');
    expect(reason(await viaGoogle({}, { state: 'forged' }))).toBe('expired');
    expect(reason(await viaGoogle({}, { noCookie: true }))).toBe('expired');

    const email = `off${uniq()}@gmail.com`;
    await registerOrg({ email });
    await UserModel.updateOne({ email }, { status: 'disabled' });
    expect(reason(await viaGoogle({ email }))).toBe('disabled');
  });

  it('sends invited people to their invitation instead of a new organization', async () => {
    const admin = await registerOrg();
    const email = `inv${uniq()}@gmail.com`;
    await request(app).post('/api/v1/users/invitations').set(auth(admin.token)).send({ email, role: 'employee' }).expect(201);
    expect(reason(await viaGoogle({ email }))).toBe('invited');
  });

  it('only returns to pages inside the app', () => {
    expect(safeNext('/customers?x=1')).toBe('/customers?x=1');
    for (const bad of ['//evil.dev', '/\\evil.dev', 'https://evil.dev', '/a\\b', undefined]) expect(safeNext(bad)).toBe('/dashboard');
  });
});

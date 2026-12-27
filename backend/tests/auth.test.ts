import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, PASSWORD, uniq } from './helpers';
import { UserModel } from '../src/modules/users/user.model';
import { sha256 } from '../src/common/utils/crypto';
import { RefreshTokenModel } from '../src/modules/auth/refresh-token.model';

const rtHash = (cookies: string[]) => sha256(decodeURIComponent(cookies.join(';').match(/aba_rt=([^;]+)/)![1]!));

describe('auth', () => {
  it('registers an org admin and returns session', async () => {
    const { token, user, cookie } = await registerOrg();
    expect(token).toBeTruthy();
    expect(user.role).toBe('org_admin');
    expect(cookie.join(';')).toMatch(/aba_rt=.*HttpOnly/i);
    const me = await request(app).get('/api/v1/auth/me').set(auth(token));
    expect(me.status).toBe(200);
    expect(me.body.data.permissions).toContain('users:manage');
  });

  it('rejects weak passwords and duplicate emails', async () => {
    const weak = await request(app).post('/api/v1/auth/register').send({ organizationName: 'X Co', fullName: 'A B', email: `w${uniq()}@t.dev`, password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
    const email = `dup${uniq()}@t.dev`;
    await registerOrg({ email });
    const dup = await request(app).post('/api/v1/auth/register').send({ organizationName: 'Y Co', fullName: 'A B', email, phone: '+9779812345678', password: PASSWORD, confirmPassword: PASSWORD });
    expect(dup.status).toBe(409);
  });

  it('logs in, rotates refresh token and detects reuse', async () => {
    const email = `login${uniq()}@t.dev`;
    await registerOrg({ email });
    const bad = await request(app).post('/api/v1/auth/login').send({ email, password: 'WrongPass123' });
    expect(bad.status).toBe(401);
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
    expect(login.status).toBe(200);
    const c1 = ([] as string[]).concat(login.headers['set-cookie']);
    const r1 = await request(app).post('/api/v1/auth/refresh').set('Cookie', c1);
    expect(r1.status).toBe(200);
    const c2 = ([] as string[]).concat(r1.headers['set-cookie']);
    // reuse of the old token after the grace window -> revoked family
    await RefreshTokenModel.updateOne({ tokenHash: rtHash(c1) }, { revokedAt: new Date(Date.now() - 60_000) });
    const reuse = await request(app).post('/api/v1/auth/refresh').set('Cookie', c1);
    expect(reuse.status).toBe(401);
    const afterReuse = await request(app).post('/api/v1/auth/refresh').set('Cookie', c2);
    expect(afterReuse.status).toBe(401);
  });

  it('tolerates concurrent refreshes of the same token (several tabs)', async () => {
    const email = `multi${uniq()}@t.dev`;
    await registerOrg({ email });
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
    const c1 = ([] as string[]).concat(login.headers['set-cookie']);
    const [a, b] = await Promise.all([1, 2].map(() => request(app).post('/api/v1/auth/refresh').set('Cookie', c1)));
    expect([a!.status, b!.status]).toEqual([200, 200]);
    // Both new sessions keep working: no family revocation.
    for (const r of [a!, b!]) expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', ([] as string[]).concat(r.headers['set-cookie']))).status).toBe(200);
  });

  it('keeps people who use the app signed in, and signs out after 7 days without use', async () => {
    const DAY = 86400_000;
    const cookies = (r: request.Response) => ([] as string[]).concat(r.headers['set-cookie']);
    const renew = (c: string[], idleMs?: number) => request(app).post('/api/v1/auth/refresh').set('Cookie', c).send(idleMs === undefined ? {} : { idleMs });
    const daysLeft = async (c: string[]) => ((await RefreshTokenModel.findOne({ tokenHash: rtHash(c) }).lean())!.expiresAt.getTime() - Date.now()) / DAY;
    const { cookie } = await registerOrg();
    expect(await daysLeft(cookie)).toBeCloseTo(7, 1);
    // Six quiet days, then used again: a full week from now.
    await RefreshTokenModel.updateOne({ tokenHash: rtHash(cookie) }, { expiresAt: new Date(Date.now() + DAY) });
    const used = cookies(await renew(cookie, 0));
    expect(await daysLeft(used)).toBeCloseTo(7, 1);
    // An open tab renewing by itself does not extend past a week from the last real use.
    await RefreshTokenModel.updateOne({ tokenHash: rtHash(used) }, { expiresAt: new Date(Date.now() + DAY) });
    const tab = await renew(used, 6 * DAY);
    expect(tab.status).toBe(200);
    expect(await daysLeft(cookies(tab))).toBeCloseTo(1, 1);
    expect(Number(cookies(tab).join(';').match(/Max-Age=(\d+)/)![1]) / 86400).toBeCloseTo(1, 1);
    // The week is over: sign in again.
    await RefreshTokenModel.updateOne({ tokenHash: rtHash(cookies(tab)) }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await renew(cookies(tab), 0)).status).toBe(401);
  });

  it('applies the 7 days to sessions that started with a longer limit', async () => {
    const { cookie } = await registerOrg();
    await RefreshTokenModel.collection.updateOne({ tokenHash: rtHash(cookie) }, { $set: { createdAt: new Date(Date.now() - 8 * 86400_000), expiresAt: new Date(Date.now() + 22 * 86400_000) } });
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401);
  });

  it('resets password via token', async () => {
    const email = `reset${uniq()}@t.dev`;
    await registerOrg({ email });
    const f = await request(app).post('/api/v1/auth/forgot-password').send({ email });
    expect(f.status).toBe(200);
    // simulate the emailed token
    const token = 'a'.repeat(64);
    await UserModel.updateOne({ email }, { passwordResetTokenHash: sha256(token), passwordResetExpires: new Date(Date.now() + 60000) });
    const r = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'NewStrongPass456' });
    expect(r.status).toBe(200);
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: 'NewStrongPass456' });
    expect(login.status).toBe(200);
  });

  it('requires a bearer token', async () => {
    const r = await request(app).get('/api/v1/auth/me');
    expect(r.status).toBe(401);
  });
});

describe('users & RBAC', () => {
  it('invites a user, who accepts and gets limited permissions', async () => {
    const admin = await registerOrg();
    const email = `emp${uniq()}@t.dev`;
    const inv = await request(app).post('/api/v1/users/invitations').set(auth(admin.token)).send({ email, role: 'viewer' });
    expect(inv.status).toBe(201);
    expect(inv.body.data.inviteLink).toMatch(/accept-invitation\?token=/); // SMTP not configured in tests
    const token = new URL(inv.body.data.inviteLink).searchParams.get('token');
    const acc = await request(app).post('/api/v1/auth/accept-invitation').send({ token, fullName: 'View Er', password: PASSWORD });
    expect(acc.status).toBe(201);
    const viewerToken = acc.body.data.accessToken;
    const forbidden = await request(app).post('/api/v1/users/invitations').set(auth(viewerToken)).send({ email: `x${uniq()}@t.dev`, role: 'viewer' });
    expect(forbidden.status).toBe(403);
    const list = await request(app).get('/api/v1/users').set(auth(viewerToken));
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(2);
  });

  it('isolates organizations', async () => {
    const a = await registerOrg();
    const b = await registerOrg();
    const r = await request(app).get(`/api/v1/users/${b.user.id}`).set(auth(a.token));
    expect(r.status).toBe(404);
  });

  it('prevents removing the last admin', async () => {
    const a = await registerOrg();
    const r = await request(app).patch(`/api/v1/users/${a.user.id}`).set(auth(a.token)).send({ role: 'viewer' });
    expect(r.status).toBe(400);
  });

  it('updates organization settings partially', async () => {
    const a = await registerOrg();
    const r = await request(app).patch('/api/v1/organizations/current').set(auth(a.token)).send({ settings: { brand: { voice: 'Friendly' } } });
    expect(r.status).toBe(200);
    expect(r.body.data.settings.brand.voice).toBe('Friendly');
    expect(r.body.data.settings.approvals.bulkEmail).toBe(false); // bulk sends need no approval by default; untouched by a partial update
    const logs = await request(app).get('/api/v1/audit-logs').set(auth(a.token));
    expect(logs.body.data.some((l: { action: string }) => l.action === 'organization.updated')).toBe(true);
  });
});

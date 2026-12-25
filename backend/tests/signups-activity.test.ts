import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, auth, PASSWORD, registerOrg, uniq } from './helpers';
import { env } from '../src/config/env';
import { ensureEnvAdmin } from '../src/modules/auth/env-admin';
import { UserActivityModel } from '../src/modules/user-activity/user-activity.model';
import { describeRequest } from '../src/modules/user-activity/user-activity.service';

const original = { ...env };
afterEach(() => { Object.assign(env, { ADMIN_EMAIL: original.ADMIN_EMAIL, ADMIN_PASSWORD: original.ADMIN_PASSWORD, ADMIN_ORG_NAME: original.ADMIN_ORG_NAME }); });

const owner = async () => {
  const email = `owner${uniq()}@t.dev`;
  Object.assign(env, { ADMIN_EMAIL: email, ADMIN_PASSWORD: PASSWORD, ADMIN_ORG_NAME: `Owner ${uniq()}` });
  await ensureEnvAdmin();
  return (await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })).body.data.accessToken as string;
};
type Item = { kind: string; title: string; detail?: string; failed?: boolean; link?: string };

describe('signups and activity records', () => {
  it('shows the platform owner each signup and what they did or did not do', async () => {
    const own = await owner();
    const p = await registerOrg({ fullName: 'Busy Person' });
    const idle = await registerOrg({ fullName: 'Idle Person' });
    const cust = (await request(app).post('/api/v1/customers').set(auth(p.token)).send({ fullName: 'Secret Customer', email: `c${uniq()}@t.dev` })).body.data;
    await request(app).post(`/api/v1/customers/${cust._id}/notes`).set(auth(p.token)).send({ body: 'private note' }).expect(201);
    await request(app).post('/api/v1/tasks').set(auth(p.token)).send({ title: 'Call back' }).expect(201);
    await request(app).post('/api/v1/tasks').set(auth(p.token)).send({}).expect(400);
    await request(app).post('/api/v1/user-activity/page').set(auth(p.token)).send({ path: '/lead-finder' }).expect(204);
    await request(app).post('/api/v1/user-activity/page').set(auth(p.token)).send({ path: '/reset?token=x' }).expect(400);
    await request(app).post('/api/v1/auth/login').send({ email: p.user.email, password: 'WrongPass1234' }).expect(401);
    await request(app).post('/api/v1/auth/logout').set('Cookie', p.cookie).expect(200);

    const timeline = async () => (await request(app).get(`/api/v1/admin/signups/${p.user.id}/activity?limit=100`).set(auth(own)).expect(200)).body.data.items as Item[];
    // Activity is saved just after each response.
    await vi.waitFor(async () => expect((await timeline()).map((i) => i.title)).toEqual(expect.arrayContaining(['Signed up', 'Opened lead finder', 'Failed sign-in attempt', 'Signed out'])), { timeout: 5000 });
    await vi.waitFor(async () => expect(await UserActivityModel.countDocuments({ userId: p.user.id, kind: 'action' })).toBe(2), { timeout: 5000 });
    const items = await timeline();
    expect(items.some((i) => i.failed && /Did not go through \(400\)/.test(i.detail ?? ''))).toBe(true);
    // Another organization's customers and notes stay private.
    expect(JSON.stringify(items)).not.toMatch(/Secret Customer|private note|\/customers\//);

    const list = await request(app).get('/api/v1/admin/signups?limit=100&method=email').set(auth(own)).expect(200);
    const row = (id: string) => list.body.data.find((r: { id: string }) => r.id === id);
    expect(row(p.user.id)).toMatchObject({ fullName: 'Busy Person', method: 'email', did: { contacts: 1, connections: 0, messages: 0, pages: 1, actions: 1 } });
    expect(row(idle.user.id).did).toEqual({ contacts: 0, connections: 0, messages: 0, campaigns: 0, pages: 0, actions: 0 });
    expect(list.body.meta.last24h).toBeGreaterThanOrEqual(2);
    expect((await request(app).get('/api/v1/admin/signups?search=busy').set(auth(own))).body.data.length).toBeGreaterThan(0);

    // The person's own admin sees the full timeline, and can narrow it.
    const mine = await request(app).get(`/api/v1/admin/users/${p.user.id}/activity?kind=page`).set(auth(p.token)).expect(200);
    expect(mine.body.data.items.map((i: Item) => i.kind)).toEqual(['page']);
  });

  it('is only for the platform owner, and follows ADMIN_EMAIL', async () => {
    const first = await owner();
    expect((await request(app).get('/api/v1/auth/me').set(auth(first))).body.data.platformOwner).toBe(true);
    const other = await registerOrg();
    expect((await request(app).get('/api/v1/auth/me').set(auth(other.token))).body.data.platformOwner).toBe(false);
    await request(app).get('/api/v1/admin/signups').set(auth(other.token)).expect(403);
    await request(app).get(`/api/v1/admin/signups/${other.user.id}/activity`).set(auth(other.token)).expect(403);
    const second = await owner();
    await request(app).get('/api/v1/admin/signups').set(auth(second)).expect(200);
    await request(app).get('/api/v1/admin/signups').set(auth(first)).expect(403);
  });

  it('names actions in plain words', () => {
    expect(describeRequest('POST', '/customers/merge')).toBe('Merge duplicates');
    expect(describeRequest('PUT', '/something-new/64b0c0c0c0c0c0c0c0c0c0c0')).toBe('Saved something new');
  });
});

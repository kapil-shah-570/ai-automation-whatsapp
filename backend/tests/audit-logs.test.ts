import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, auth, PASSWORD, registerOrg, uniq } from './helpers';
import { env } from '../src/config/env';
import { ensureEnvAdmin } from '../src/modules/auth/env-admin';
import { auditDetails, describeAudit, kindOf } from '../src/modules/audit-logs/audit-describe';

const original = { ...env };
afterEach(() => { Object.assign(env, { ADMIN_EMAIL: original.ADMIN_EMAIL, ADMIN_PASSWORD: original.ADMIN_PASSWORD, ADMIN_ORG_NAME: original.ADMIN_ORG_NAME }); });

const member = async (token: string, role: string, fullName: string) => {
  const inv = await request(app).post('/api/v1/users/invitations').set(auth(token)).send({ email: `m${uniq()}@t.dev`, role }).expect(201);
  const r = await request(app).post('/api/v1/auth/accept-invitation').send({ token: new URL(inv.body.data.inviteLink).searchParams.get('token'), fullName, password: PASSWORD }).expect(201);
  return { token: r.body.data.accessToken as string, id: r.body.data.user.id as string, email: r.body.data.user.email as string };
};
type Log = { title: string; details: string; failed: boolean; kind: string; at: string; person: { name: string } | null; target: { name: string } | null };

describe('audit logs per person', () => {
  it('shows one person\'s entries, in plain words, with filters, pages and a file', async () => {
    const boss = await registerOrg({ fullName: 'Bina Boss' });
    const sam = await member(boss.token, 'employee', 'Sam Staff');
    await request(app).post('/api/v1/auth/login').send({ email: sam.email, password: 'WrongPass1234' }).expect(401);
    await request(app).post('/api/v1/tasks').set(auth(sam.token)).send({ title: 'Call back' }).expect(201);
    await request(app).post('/api/v1/tasks').set(auth(sam.token)).send({}).expect(400);
    await request(app).patch(`/api/v1/users/${sam.id}`).set(auth(boss.token)).send({ role: 'support_agent' }).expect(200);

    const get = async (q = '') => (await request(app).get(`/api/v1/audit-logs?${q}`).set(auth(boss.token)).expect(200)).body as { data: Log[]; meta: { total: number } };
    // Some entries are saved just after the response.
    await vi.waitFor(async () => expect((await get(`userId=${sam.id}`)).meta.total).toBe(5), { timeout: 5000 });
    const { data } = await get(`userId=${sam.id}`);
    expect(data.map((l) => l.title)).toEqual(expect.arrayContaining(['Joined through an invitation', 'Failed sign-in attempt', 'Changed someone\'s role or status']));
    expect(data.find((l) => l.title.startsWith('Changed someone'))).toMatchObject({ person: { name: 'Bina Boss' }, target: { name: 'Sam Staff' }, details: 'role: support_agent', kind: 'people' });
    expect([...data].map((l) => l.at).sort().reverse()).toEqual(data.map((l) => l.at));

    expect((await get(`userId=${sam.id}&result=failed`)).data).toHaveLength(2);
    expect((await get(`userId=${sam.id}&kind=contacts`)).data).toHaveLength(2); // the two tasks
    expect((await get('kind=signin&search=failed sign')).data).toHaveLength(1);
    expect((await get('search=sam staff')).data.length).toBeGreaterThan(0);
    expect((await get('to=2020-01-01')).meta.total).toBe(0);
    const all = await get('limit=100');
    const pages = [...(await get('limit=3&page=1')).data, ...(await get('limit=3&page=2')).data];
    expect(pages).toEqual(all.data.slice(0, 6));

    const people = await request(app).get('/api/v1/audit-logs/people').set(auth(boss.token)).expect(200);
    expect(people.body.data).toHaveLength(2);
    expect(people.body.data.find((p: { id: string }) => p.id === sam.id)).toMatchObject({ fullName: 'Sam Staff', actions: 1, failed: 2 });
    const file = await request(app).get(`/api/v1/audit-logs/export?userId=${sam.id}`).set(auth(boss.token)).expect(200);
    expect(file.text).toContain('Sam Staff');
    await request(app).get('/api/v1/audit-logs').set(auth(sam.token)).expect(403);
  });

  it('keeps organizations apart; the platform owner sees all, without other organizations\' details', async () => {
    const a = await registerOrg();
    const b = await registerOrg({ fullName: 'Other Org Admin' });
    await request(app).post('/api/v1/users/invitations').set(auth(b.token)).send({ email: 'private@secret.dev', role: 'viewer' }).expect(201);
    await request(app).get(`/api/v1/audit-logs?userId=${b.user.id}`).set(auth(a.token)).expect(404);
    expect(JSON.stringify((await request(app).get('/api/v1/audit-logs?limit=200').set(auth(a.token))).body)).not.toContain('Other Org Admin');

    const email = `owner${uniq()}@t.dev`;
    Object.assign(env, { ADMIN_EMAIL: email, ADMIN_PASSWORD: PASSWORD, ADMIN_ORG_NAME: `Owner ${uniq()}` });
    await ensureEnvAdmin();
    const own = (await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })).body.data.accessToken as string;
    const seen = await request(app).get(`/api/v1/audit-logs?userId=${b.user.id}`).set(auth(own)).expect(200);
    expect(seen.body.data.map((l: Log) => l.title)).toContain('Invited someone to the team');
    expect(JSON.stringify(seen.body)).not.toContain('private@secret.dev');
  });

  it('puts entries in words', () => {
    expect(describeAudit('some.new_action')).toBe('Some new action');
    expect(auditDetails({ role: 'viewer', id: 'a'.repeat(24), count: 3, ids: ['b'.repeat(24)], method: 'google' })).toBe('role: viewer · count: 3 · method: Google');
    expect([kindOf('auth.login', undefined), kindOf('whatsapp.template_created', undefined), kindOf('whatsapp.webhook_connected', undefined), kindOf(undefined, '/tasks/1')]).toEqual(['signin', 'messages', 'other', 'contacts']);
  });
});

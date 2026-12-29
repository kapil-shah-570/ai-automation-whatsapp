import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, auth, PASSWORD, registerOrg, uniq } from './helpers';
import { env } from '../src/config/env';
import { ensureEnvAdmin } from '../src/modules/auth/env-admin';
import { MessageModel } from '../src/modules/conversations/message.model';
import { ConversationModel } from '../src/modules/conversations/conversation.model';
import { CampaignModel } from '../src/modules/campaigns/campaign.model';
import { LeadSearchModel } from '../src/modules/lead-finder/lead.model';
import { AuditLogModel } from '../src/modules/audit-logs/audit-log.model';
import { UserModel } from '../src/modules/users/user.model';

const original = { ...env };
afterEach(() => { Object.assign(env, { ADMIN_EMAIL: original.ADMIN_EMAIL, ADMIN_PASSWORD: original.ADMIN_PASSWORD, ADMIN_ORG_NAME: original.ADMIN_ORG_NAME }); });

const A = '/api/v1/admin/accounts';
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000);
const login = (email: string, password = PASSWORD) => request(app).post('/api/v1/auth/login').send({ email, password });

const owner = async () => {
  const email = `owner${uniq()}@t.dev`;
  Object.assign(env, { ADMIN_EMAIL: email, ADMIN_PASSWORD: PASSWORD, ADMIN_ORG_NAME: `Owner ${uniq()}` });
  await ensureEnvAdmin();
  const r = (await login(email)).body.data;
  return { token: r.accessToken as string, id: r.user.id as string };
};
const member = async (token: string, role = 'marketing_manager') => {
  const email = `m${uniq()}@t.dev`;
  const inv = await request(app).post('/api/v1/users/invitations').set(auth(token)).send({ email, role });
  const invite = new URL(inv.body.data.inviteLink).searchParams.get('token');
  const acc = await request(app).post('/api/v1/auth/accept-invitation').send({ token: invite, fullName: 'Mina Member', password: PASSWORD });
  return { id: acc.body.data.user.id as string, token: acc.body.data.accessToken as string, email };
};

/** Two emails today (one failed), one WhatsApp 40 days ago, a bulk email today, and a lead search. */
const work = async (admin: Awaited<ReturnType<typeof registerOrg>>, userId: string) => {
  const organizationId = admin.user.organizationId;
  await UserModel.updateOne({ _id: userId }, { createdAt: daysAgo(400) }, { timestamps: false, overwriteImmutable: true });
  const c = (await request(app).post('/api/v1/customers').set(auth(admin.token)).send({ fullName: 'Secret Customer', email: `secret${uniq()}@t.dev` })).body.data;
  const conv = await ConversationModel.create({ organizationId, customerId: c._id, channel: 'email' });
  const camp = await CampaignModel.create({ organizationId, name: 'Offer', channel: 'email', status: 'completed', audience: { type: 'all' }, launchedAt: new Date(), launchedBy: userId, createdBy: userId });
  const base = { organizationId, conversationId: conv._id, customerId: c._id, direction: 'outbound' as const, channel: 'email' as const, type: 'email' as const };
  await MessageModel.create([
    { ...base, subject: 'Private topic', status: 'delivered' as const, sentBy: userId },
    { ...base, subject: 'Private topic', status: 'failed' as const, sentBy: userId },
    { ...base, subject: 'Private topic', status: 'sent' as const, source: 'campaign' as const, campaignId: camp._id },
  ]);
  const old = await MessageModel.create({ ...base, channel: 'whatsapp', type: 'text', body: 'private words', status: 'read', sentBy: userId });
  await MessageModel.updateOne({ _id: old._id }, { createdAt: daysAgo(40) }, { timestamps: false, overwriteImmutable: true });
  await LeadSearchModel.create({ organizationId, keyword: 'hotels', location: 'Pokhara', source: 'osm', status: 'done', progress: { found: 12 }, createdBy: userId });
};

describe('admin accounts', () => {
  it('shows what one person did per day, week, month, year, with topics and addresses', async () => {
    const admin = await registerOrg();
    const m = await member(admin.token);
    await work(admin, m.id);
    const d = (await request(app).get(`${A}/${m.id}`).set(auth(admin.token)).expect(200)).body.data;
    expect(d).toMatchObject({ email: m.email, hasPassword: true, googleLinked: false, locked: null, ownOrganization: true });
    expect(d.totals.today).toMatchObject({ emails: 2, emailsNotSent: 1, whatsapp: 0, leadSearches: 1, leadsFound: 12, bulkSends: 1 });
    expect(d.totals.all).toMatchObject({ emails: 2, whatsapp: 1 });
    expect(JSON.stringify(d)).not.toMatch(/\$2[aby]\$|passwordHash/);

    for (const period of ['day', 'week', 'month', 'year']) {
      const w = (await request(app).get(`${A}/${m.id}/work?from=${daysAgo(60).toISOString().slice(0, 10)}&to=${today()}&period=${period}`).set(auth(admin.token)).expect(200)).body.data;
      expect(w.totals).toMatchObject({ emails: 2, whatsapp: 1, leadsFound: 12 });
      expect(w.rows[0]).toMatchObject({ emails: 2, leadSearches: 1 });
      if (period === 'day') expect(w.rows).toHaveLength(61);
      if (period === 'week') expect(new Date(`${w.rows[0].start}T00:00:00Z`).getUTCDay()).toBe(1);
      if (period === 'month') expect(w.rows[0]).toMatchObject({ start: `${today().slice(0, 7)}-01`, whatsapp: 0 });
    }

    const msgs = (await request(app).get(`${A}/${m.id}/messages?channel=email`).set(auth(admin.token)).expect(200)).body;
    expect(msgs.meta.total).toBe(3);
    expect(msgs.data[0]).toMatchObject({ subject: 'Private topic', customerId: { fullName: 'Secret Customer' } });
    const s = (await request(app).get(`${A}/${m.id}/searches`).set(auth(admin.token)).expect(200)).body.data;
    expect(s[0]).toMatchObject({ keyword: 'hotels', location: 'Pokhara', progress: { found: 12 } });

    const list = (await request(app).get(`${A}?from=${today()}&to=${today()}&sort=emails`).set(auth(admin.token)).expect(200)).body;
    expect(list.data[0]).toMatchObject({ id: m.id, work: { emails: 2, emailsNotSent: 1, leadsFound: 12 } });
    expect(list.meta).toMatchObject({ total: 2, totals: { emails: 2, contactsAdded: 1 } });
    // Only admins, and only their own team.
    await request(app).get(`${A}?from=${today()}&to=${today()}`).set(auth(m.token)).expect(403);
    const stranger = await registerOrg();
    for (const path of ['', `/work?from=${today()}&to=${today()}`, '/messages', '/searches', '/activity']) await request(app).get(`${A}/${m.id}${path}`).set(auth(stranger.token)).expect(404);
    await request(app).post(`${A}/${m.id}/password`).set(auth(stranger.token)).send({ password: 'Another12345' }).expect(404);
  });

  it('gives the platform owner every organization, without customers and message texts', async () => {
    const own = await owner();
    const admin = await registerOrg({ fullName: 'Other Boss' });
    await work(admin, admin.user.id);
    const list = (await request(app).get(`${A}?from=${today()}&to=${today()}&search=${admin.user.email}`).set(auth(own.token)).expect(200)).body;
    expect(list.data).toHaveLength(1);
    expect(list.data[0].work).toMatchObject({ emails: 2 });
    const msgs = (await request(app).get(`${A}/${admin.user.id}/messages`).set(auth(own.token)).expect(200)).body;
    expect(msgs.meta.total).toBe(4);
    const activity = (await request(app).get(`${A}/${admin.user.id}/activity`).set(auth(own.token)).expect(200)).body;
    expect(JSON.stringify([msgs, activity])).not.toMatch(/Secret Customer|Private topic|private words|secret\d/);
    expect((await request(app).get(`${A}/${admin.user.id}/searches`).set(auth(own.token)).expect(200)).body.data[0].location).toBe('Pokhara');
  });

  it('changes the login: email, password, status, sign out', async () => {
    const admin = await registerOrg();
    const m = await member(admin.token);
    const NEXT = 'BrandNew12345';
    await request(app).post(`${A}/${m.id}/password`).set(auth(admin.token)).send({ password: 'short' }).expect(400);
    await request(app).post(`${A}/${m.id}/password`).set(auth(admin.token)).send({ password: NEXT }).expect(200);
    await request(app).get('/api/v1/auth/me').set(auth(m.token)).expect(401);
    await login(m.email).expect(401);
    await login(m.email, NEXT).expect(200);
    const logged = await AuditLogModel.find({ resourceId: m.id }).lean();
    expect(logged.map((l) => l.action)).toContain('user.password_set_by_admin');
    expect(JSON.stringify(logged)).not.toContain(NEXT);

    const email = `new${uniq()}@t.dev`;
    await request(app).patch(`${A}/${m.id}`).set(auth(admin.token)).send({ email: admin.user.email }).expect(409);
    const r = await request(app).patch(`${A}/${m.id}`).set(auth(admin.token)).send({ email: email.toUpperCase(), fullName: 'Mina New', role: 'viewer' }).expect(200);
    expect(r.body.data).toMatchObject({ email, fullName: 'Mina New', role: 'viewer', emailVerified: false });
    await login(m.email, NEXT).expect(401);
    await login(email, NEXT).expect(200);
    expect((await request(app).post(`${A}/${m.id}/reset-link`).set(auth(admin.token)).expect(200)).body.data.email).toBe(email);
    await request(app).post(`${A}/${m.id}/sign-out`).set(auth(admin.token)).expect(200);
    await request(app).patch(`${A}/${m.id}`).set(auth(admin.token)).send({ status: 'disabled' }).expect(200);
    expect((await login(email, NEXT)).status).not.toBe(200);
  });

  it('protects your own account and the main admin account', async () => {
    const own = await owner();
    const colleague = await member(own.token, 'org_admin');
    for (const [id, token] of [[own.id, own.token], [own.id, colleague.token], [colleague.id, colleague.token]] as const) {
      await request(app).post(`${A}/${id}/password`).set(auth(token)).send({ password: 'Another12345' }).expect(403);
      await request(app).patch(`${A}/${id}`).set(auth(token)).send({ email: `x${uniq()}@t.dev` }).expect(403);
    }
    // The owner can control other organizations; the last admin there cannot be removed.
    const other = await registerOrg();
    await request(app).patch(`${A}/${other.user.id}`).set(auth(own.token)).send({ status: 'disabled' }).expect(400);
    await request(app).post(`${A}/${other.user.id}/password`).set(auth(own.token)).send({ password: 'Another12345' }).expect(200);
    await vi.waitFor(async () => expect(await AuditLogModel.countDocuments({ organizationId: other.user.organizationId, action: 'user.password_set_by_admin' })).toBe(1));
  });
});

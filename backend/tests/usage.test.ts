import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { app, registerOrg, auth, PASSWORD, uniq } from './helpers';
import { MessageModel } from '../src/modules/conversations/message.model';
import { CampaignModel } from '../src/modules/campaigns/campaign.model';
import { UsageDailyModel } from '../src/modules/admin/usage.model';
import { addDays, dayIn } from '../src/modules/admin/usage.service';

const addMember = async (adminToken: string, role: string, fullName: string) => {
  const inv = await request(app).post('/api/v1/users/invitations').set(auth(adminToken)).send({ email: `${role}${uniq()}@t.dev`, role });
  const token = new URL(inv.body.data.inviteLink).searchParams.get('token');
  const acc = await request(app).post('/api/v1/auth/accept-invitation').send({ token, fullName, password: PASSWORD });
  expect(acc.status).toBe(201);
  return { token: acc.body.data.accessToken as string, id: acc.body.data.user.id as string };
};

describe('admin sending records', () => {
  it('keeps a daily record per person and channel, and every message stays viewable', async () => {
    const admin = await registerOrg();
    const agent = await addMember(admin.token, 'marketing_manager', 'Bulk Sender');
    const org = new Types.ObjectId(admin.user.organizationId as string);
    const agentId = new Types.ObjectId(agent.id);
    const now = new Date();
    const yesterday = new Date(now.getTime() - 86400_000);
    const today = dayIn(now, 'UTC');

    // A bulk email send created by the admin but launched by the agent: the agent is credited.
    const camp = await CampaignModel.create({
      organizationId: org, name: 'December offer', channel: 'email', status: 'completed', audience: { type: 'all' },
      createdBy: new Types.ObjectId(admin.user.id as string), launchedBy: agentId, launchedAt: now,
    });
    const base = { organizationId: org, conversationId: new Types.ObjectId(), customerId: new Types.ObjectId(), direction: 'outbound' };
    const docs = [
      ...['delivered', 'delivered', 'delivered', 'read', 'failed'].map((status) => ({ ...base, channel: 'email', type: 'email', source: 'campaign', campaignId: camp._id, status, subject: 'Offer', createdAt: now })),
      { ...base, channel: 'whatsapp', source: 'agent', sentBy: agentId, status: 'read', body: 'Hi', createdAt: now },
      { ...base, channel: 'whatsapp', source: 'agent', sentBy: agentId, status: 'sent', body: 'Hello', createdAt: now },
      { ...base, channel: 'whatsapp', source: 'agent', sentBy: agentId, status: 'delivered', body: 'Old one', createdAt: yesterday },
      { ...base, channel: 'whatsapp', source: 'workflow', status: 'delivered', body: 'Auto reply', createdAt: now },
      { ...base, direction: 'inbound', channel: 'whatsapp', source: 'customer', status: 'received', body: 'Not counted', createdAt: now },
    ];
    await MessageModel.collection.insertMany(docs.map((d) => ({ ...d, updatedAt: d.createdAt })));

    const from = addDays(today, -3);
    const r = await request(app).get(`/api/v1/admin/usage?from=${from}&to=${today}`).set(auth(admin.token));
    expect(r.status).toBe(200);
    const u = r.body.data;
    expect(u.totals.email).toMatchObject({ total: 5, delivered: 4, read: 1, failed: 1 });
    expect(u.totals.whatsapp.total).toBe(4);
    expect(u.daily).toHaveLength(4); // every date of the range, even empty ones
    expect(u.daily[0].date).toBe(today);
    const me = u.users.find((x: { userId: string }) => x.userId === agent.id);
    expect(me).toMatchObject({ name: 'Bulk Sender', campaigns: 1, activeDays: 2 });
    expect(me.email.total).toBe(5);
    expect(me.whatsapp.total).toBe(3);
    expect(me.bulk.total).toBe(5);
    expect(u.users.find((x: { userId: string }) => x.userId === 'automation').whatsapp.total).toBe(1);

    // Stored as lasting records with their own ids.
    const stored = await UsageDailyModel.find({ organizationId: org, userId: agentId }).lean();
    expect(stored.length).toBe(3); // today email bulk, today whatsapp direct, yesterday whatsapp direct
    expect(stored.every((s) => Types.ObjectId.isValid(s._id))).toBe(true);

    const mine = await request(app).get(`/api/v1/admin/users/${agent.id}/usage?from=${from}&to=${today}`).set(auth(admin.token));
    expect(mine.status).toBe(200);
    expect(mine.body.data.records).toHaveLength(3);

    // Every single message, filterable by person and by campaign.
    const msgs = await request(app).get(`/api/v1/admin/messages?userId=${agent.id}&limit=50`).set(auth(admin.token));
    expect(msgs.body.meta.total).toBe(8);
    expect(msgs.body.data.every((m: { sentByName: string }) => m.sentByName === 'Bulk Sender')).toBe(true);
    const byCamp = await request(app).get(`/api/v1/admin/messages?campaignId=${camp._id}&status=failed`).set(auth(admin.token));
    expect(byCamp.body.meta.total).toBe(1);
    expect((await request(app).get('/api/v1/admin/messages?userId=automation').set(auth(admin.token))).body.meta.total).toBe(1);

    const sends = await request(app).get('/api/v1/admin/sends').set(auth(admin.token));
    expect(sends.body.data).toHaveLength(1);
    expect(sends.body.data[0].sentBy.fullName).toBe('Bulk Sender');

    const csv = await request(app).get(`/api/v1/admin/usage/export?from=${from}&to=${today}`).set(auth(admin.token));
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text).toContain('Record ID');
    const mcsv = await request(app).get(`/api/v1/admin/messages/export?userId=${agent.id}`).set(auth(admin.token));
    expect(mcsv.text.trim().split('\n')).toHaveLength(9); // header + 8

    const ov = await request(app).get('/api/v1/admin/overview?days=7').set(auth(admin.token));
    const row = ov.body.data.team.find((x: { id: string }) => x.id === agent.id);
    expect(row.done).toMatchObject({ whatsappSent: 3, emailsSent: 5, bulkSent: 5 });

    expect((await request(app).get('/api/v1/admin/usage?from=2026-13-01&to=2026-01-01').set(auth(admin.token))).status).toBe(400);
    expect((await request(app).get(`/api/v1/admin/usage?from=${from}&to=${today}`).set(auth(agent.token))).status).toBe(403);
  });
});

import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, uniq } from './helpers';
import { Types } from 'mongoose';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { MessageModel } from '../src/modules/conversations/message.model';
import { CampaignModel } from '../src/modules/campaigns/campaign.model';
import { explainWaError } from '../src/modules/whatsapp/wa-errors';

const phone = () => `+97798${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

describe('Send page: promotions need agreement, which the sender can record', () => {
  it('estimate counts, then marking the selection as agreed (never people who unsubscribed)', async () => {
    const { token } = await registerOrg();
    const tag = `t${uniq()}`;
    const add = (body: Record<string, unknown>) => request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'P', tags: [tag], ...body }).expect(201).then((r) => r.body.data);
    const a = await add({ phone: phone() });
    await add({ phone: phone() });
    const out = await add({ phone: phone() });
    await add({ email: `n${uniq()}@t.dev` }); // no phone
    await request(app).patch(`/api/v1/customers/${out._id}/consent`).set(auth(token)).send({ channel: 'whatsapp', status: 'opted_out' }).expect(200);
    await CustomerModel.updateOne({ _id: a._id }, { lastInboundAt: new Date() });

    const audience = { type: 'rules', rules: { match: 'all', conditions: [{ field: 'tags', operator: 'in', value: [tag] }] } };
    const est = () => request(app).post('/api/v1/campaigns/estimate').set(auth(token)).send({ channel: 'whatsapp', audience }).then((r) => r.body.data);
    expect(await est()).toEqual({ total: 4, reachable: 2, optedIn: 0, reachableInWindow: 1, optedInInWindow: 0, dailyLimit: null });

    expect((await request(app).post('/api/v1/campaigns/opt-in').set(auth(token)).send({ channel: 'whatsapp', audience })).status).toBe(400); // must confirm
    const r = await request(app).post('/api/v1/campaigns/opt-in').set(auth(token)).send({ channel: 'whatsapp', audience, confirm: true });
    expect(r.body.data).toEqual({ updated: 2 });
    expect(await est()).toMatchObject({ reachable: 2, optedIn: 2, optedInInWindow: 1 });
    expect((await CustomerModel.findById(out._id).lean())!.consent!.whatsapp!.status).toBe('opted_out');
  });

  it('shows every person with the reason they are skipped, and follows up with the people a send reached', async () => {
    const { token } = await registerOrg();
    const tag = `p${uniq()}`;
    const add = (body: Record<string, unknown>) => request(app).post('/api/v1/customers').set(auth(token)).send({ tags: [tag], ...body }).expect(201).then((r) => r.body.data);
    const recent = await add({ fullName: 'Recent Rai', phone: phone() });
    const old = await add({ fullName: 'Old Oli', phone: phone() });
    await add({ fullName: 'No Phone', email: `np${uniq()}@t.dev` });
    await CustomerModel.updateOne({ _id: recent._id }, { lastInboundAt: new Date() });
    const audience = { type: 'rules', rules: { match: 'all', conditions: [{ field: 'tags', operator: 'in', value: [tag] }] } };
    const preview = (body: Record<string, unknown>) => request(app).post('/api/v1/campaigns/audience-preview').set(auth(token)).send({ channel: 'whatsapp', audience, ...body }).then((r) => r.body);

    // Service update with an approved template: everyone with a number.
    let p = await preview({ purpose: 'service' });
    expect(p.meta).toMatchObject({ selected: 3, willGet: 2, skipped: 1 });
    expect(p.data.find((r: { fullName: string }) => r.fullName === 'No Phone').reason).toBe('No phone number');
    // A written message: only the person who wrote in the last 24 hours.
    p = await preview({ purpose: 'service', needsWindow: true, show: 'skipped' });
    expect(p.data.map((r: { fullName: string; reason: string }) => [r.fullName, r.reason]).sort()).toEqual([['No Phone', 'No phone number'], ['Old Oli', 'Has not messaged you in the last 24 hours']]);
    // Promotion: nobody agreed yet.
    p = await preview({ purpose: 'marketing', show: 'will' });
    expect(p.meta.willGet).toBe(0);

    // A written WhatsApp message to people who never wrote in: refused clearly at launch.
    const c = await request(app).post('/api/v1/campaigns').set(auth(token)).send({ name: 'Hello', channel: 'whatsapp', purpose: 'service', audience: { type: 'customers', customerIds: [old._id] }, content: { whatsapp: { type: 'text', text: 'Hi {{customer.firstName}}' } } }).expect(201);
    const l = await request(app).post(`/api/v1/campaigns/${c.body.data._id}/launch`).set(auth(token)).send({});
    expect(l.status).toBe(400);
    expect(l.body.error.message).toMatch(/last 24 hours/);

    // Follow-up: who read it, who did not.
    const orgId = (await CustomerModel.findById(recent._id).lean())!.organizationId;
    const base = { organizationId: orgId, conversationId: new Types.ObjectId(), channel: 'whatsapp', direction: 'outbound', type: 'text', campaignId: c.body.data._id };
    await MessageModel.collection.insertMany([{ ...base, customerId: recent._id && new Types.ObjectId(recent._id), status: 'read' }, { ...base, customerId: new Types.ObjectId(old._id), status: 'failed' }].map((m) => ({ ...m, organizationId: new Types.ObjectId(String(orgId)), campaignId: new Types.ObjectId(c.body.data._id) })));
    const f = (group: string) => request(app).get(`/api/v1/campaigns/${c.body.data._id}/follow-up?group=${group}`).set(auth(token)).then((r) => r.body.data);
    expect((await f('read')).customerIds).toEqual([recent._id]);
    expect((await f('failed')).customerIds).toEqual([old._id]);
    expect((await f('all')).total).toBe(2);
  });
});

describe('deleting sends', () => {
  it('deletes any send, one or all WhatsApp promotions, with or without its messages', async () => {
    const { token } = await registerOrg();
    const cust = (await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'D', phone: phone() }).expect(201)).body.data;
    const make = (name: string, purpose: string, channel = 'whatsapp') => request(app).post('/api/v1/campaigns').set(auth(token))
      .send({ name, channel, purpose, audience: { type: 'customers', customerIds: [cust._id] }, content: channel === 'whatsapp' ? { whatsapp: { type: 'text', text: 'Hi' } } : { email: { subject: 's', html: '<p>b</p>' } } })
      .expect(201).then((r) => r.body.data._id as string);
    const promo1 = await make('P1', 'marketing');
    const promo2 = await make('P2', 'marketing');
    const update = await make('U1', 'service');
    const mail = await make('E1', 'marketing', 'email');
    await CampaignModel.updateOne({ _id: promo1 }, { status: 'completed' }); // finished sends can be deleted now
    const orgId = (await CustomerModel.findById(cust._id).lean())!.organizationId;
    const msg = (campaignId: string) => ({ organizationId: orgId, conversationId: new Types.ObjectId(), customerId: new Types.ObjectId(cust._id), channel: 'whatsapp', direction: 'outbound', type: 'text', status: 'delivered', campaignId: new Types.ObjectId(campaignId) });
    await MessageModel.collection.insertMany([msg(promo1), msg(promo2), msg(update)]);

    // One send, keeping its messages in the chat history.
    const one = await request(app).delete(`/api/v1/campaigns/${update}`).set(auth(token));
    expect(one.body.data).toEqual({ deleted: true, messagesDeleted: 0 });
    expect(await MessageModel.countDocuments({ organizationId: orgId, customerId: cust._id })).toBe(3);

    // Every WhatsApp promotion, with messages. The email send stays.
    const all = await request(app).post('/api/v1/campaigns/bulk-delete').set(auth(token)).send({ channel: 'whatsapp', purpose: 'marketing', withMessages: true });
    expect(all.body.data).toEqual({ deleted: 2, messagesDeleted: 2 });
    expect(await CampaignModel.exists({ _id: mail })).toBeTruthy();
    expect(await MessageModel.countDocuments({ organizationId: orgId, customerId: cust._id })).toBe(1);
    expect((await request(app).post('/api/v1/campaigns/bulk-delete').set(auth(token)).send({})).status).toBe(400);
  });
});

describe('WhatsApp health', () => {
  it('spots Meta\'s test number and a missing webhook, and explains error 131030', async () => {
    expect(explainWaError(131030, 'raw')).toMatch(/test number/);
    expect(explainWaError(99999, 'raw')).toBe('raw');
    const { token } = await registerOrg();
    let h = (await request(app).get('/api/v1/whatsapp/health').set(auth(token))).body.data;
    expect(h).toMatchObject({ testNumberLikely: false, everReceived: false });
    const cust = (await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'T', phone: phone() }).expect(201)).body.data;
    const orgId = (await CustomerModel.findById(cust._id).lean())!.organizationId;
    await MessageModel.collection.insertOne({ organizationId: new Types.ObjectId(String(orgId)), conversationId: new Types.ObjectId(), customerId: new Types.ObjectId(cust._id), channel: 'whatsapp', direction: 'outbound', type: 'template', status: 'failed', error: { code: '131030', message: 'x' }, createdAt: new Date() });
    h = (await request(app).get('/api/v1/whatsapp/health').set(auth(token))).body.data;
    expect(h).toMatchObject({ testNumberLikely: true, testNumberRefusals: 1 });
  });
});

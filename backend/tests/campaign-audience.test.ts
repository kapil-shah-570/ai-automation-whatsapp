import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { CampaignModel } from '../src/modules/campaigns/campaign.model';
import { dispatchCampaign } from '../src/modules/campaigns/campaigns.service';
import { MessageModel } from '../src/modules/conversations/message.model';
import { CustomerModel } from '../src/modules/customers/customer.model';

const realFetch = globalThis.fetch;
// Only the email company's "which domains are verified" answer is faked; no worker runs, so nothing is sent.
beforeAll(async () => { await registerAllJobs(); vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => (String(input).startsWith('https://api.resend.com')
  ? new Response(JSON.stringify({ data: [{ id: 'd1', name: 'test.dev', status: 'verified' }] }), { status: 200, headers: { 'content-type': 'application/json' } })
  : realFetch(input, init))); });
afterAll(() => { vi.restoreAllMocks(); });

const setup = async (names: string[]) => {
  const org = await registerOrg();
  await request(app).put('/api/v1/integrations/resend').set(auth(org.token)).send({ credentials: { apiKey: 're_test_key_123456' }, config: { fromEmail: 'hello@test.dev', fromName: 'Test Co' } }).expect((r) => { if (r.status !== 200) throw new Error(JSON.stringify(r.body)); });
  const ids: Record<string, string> = {};
  for (const n of names) ids[n] = (await request(app).post('/api/v1/customers').set(auth(org.token)).send({ fullName: n, email: `${n.toLowerCase()}@aud.dev` }).expect(201)).body.data._id;
  const orgId = String((await CustomerModel.findById(ids[names[0]!]).lean())!.organizationId);
  return { ...org, ids, orgId };
};
/** Runs a real dispatch and returns the names of everyone a message was made for. */
const sentTo = async (orgId: string, audience: object) => {
  const c = await CampaignModel.create({ organizationId: orgId, name: 'T', channel: 'email', purpose: 'service', status: 'scheduled', respectQuietHours: false, audience, content: { email: { subject: 's', html: '<p>b</p>' } } });
  await dispatchCampaign({ organizationId: orgId, campaignId: String(c._id) });
  const ids = await MessageModel.find({ campaignId: c._id }).distinct('customerId');
  return (await CustomerModel.find({ _id: { $in: ids } }).lean()).map((x) => x.fullName).sort();
};

describe('who a campaign goes to', () => {
  it('sends to the picked people only, never to contacts added after them', async () => {
    const { ids, orgId } = await setup(['Ana', 'Bina', 'Chetan', 'Deepa']);
    expect(await sentTo(orgId, { type: 'customers', customerIds: [ids.Ana] })).toEqual(['Ana']);
  });

  it('sends to everyone in the chosen Excel files once, and to nobody else', async () => {
    const { ids, orgId, token } = await setup(['Ana', 'Bina', 'Chetan', 'Deepa']);
    const [a, b] = [new Types.ObjectId(), new Types.ObjectId()];
    await CustomerModel.updateOne({ _id: ids.Ana }, { importIds: [a, b] });
    await CustomerModel.updateOne({ _id: ids.Bina }, { importId: a }); // imported before importIds existed
    await CustomerModel.updateOne({ _id: ids.Chetan }, { importIds: [b] });
    expect(await sentTo(orgId, { type: 'file', importIds: [a] })).toEqual(['Ana', 'Bina']);
    expect(await sentTo(orgId, { type: 'file', importIds: [a, b] })).toEqual(['Ana', 'Bina', 'Chetan']);

    const estimate = (t: string, audience: object) => request(app).post('/api/v1/campaigns/estimate').set(auth(t)).send({ channel: 'email', audience });
    expect((await estimate(token, { type: 'file', importIds: [a, b] })).body.data.total).toBe(3);
    expect((await estimate(token, { type: 'file', importIds: [] })).status).toBe(400); // never "everyone" by mistake
    const other = await registerOrg();
    expect((await estimate(other.token, { type: 'file', importIds: [a] })).body.data.total).toBe(0);
    const c = await request(app).post('/api/v1/campaigns').set(auth(token)).send({ name: 'F', channel: 'email', audience: { type: 'file', importIds: [a] }, content: { email: { subject: 's', html: '<p>b</p>' } } }).expect(201);
    expect(c.body.data.audience.importIds).toEqual([String(a)]);
  });

  it('filters by sent, pending and file, and can send only to people in a file who were not sent yet', async () => {
    const { ids, orgId, token } = await setup(['Ana', 'Bina', 'Chetan', 'Deepa']);
    const [a, b] = [new Types.ObjectId(), new Types.ObjectId()];
    await CustomerModel.updateMany({ _id: { $in: [ids.Ana, ids.Bina, ids.Chetan] } }, { importIds: [a] });
    await CustomerModel.updateOne({ _id: ids.Deepa }, { importIds: [b] });
    await sentTo(orgId, { type: 'customers', customerIds: [ids.Ana, ids.Bina, ids.Deepa] });
    await MessageModel.updateOne({ customerId: ids.Ana }, { status: 'delivered' });
    await MessageModel.updateOne({ customerId: ids.Bina }, { status: 'failed' });

    const get = async (q: string) => (await request(app).get(`/api/v1/messaging/history${q}`).set(auth(token)).expect(200)).body.data;
    const names = async (q: string) => (await get(q)).map((m: { customerId: { fullName: string } }) => m.customerId.fullName).sort();
    expect(await get('/counts?channel=email')).toEqual({ all: 3, done: 1, pending: 1, problem: 1 });
    expect(await get(`/counts?channel=email&importId=${a}`)).toEqual({ all: 2, done: 1, pending: 0, problem: 1 });
    expect(await get('/counts?channel=whatsapp')).toEqual({ all: 0, done: 0, pending: 0, problem: 0 });
    expect(await names('?channel=email&status=done')).toEqual(['Ana']);
    expect(await names('?channel=email&status=pending')).toEqual(['Deepa']);
    expect(await names(`?importId=${a}`)).toEqual(['Ana', 'Bina']);
    expect(await names(`?importId=${a}&search=bina`)).toEqual(['Bina']);
    expect(await names('?importId=none')).toEqual([]);

    // Ana got it; Bina's failed and Chetan never had one. Deepa is waiting, and in the other file.
    const file = { type: 'file', importIds: [String(a), String(b)] };
    const wa = await request(app).post('/api/v1/campaigns/estimate').set(auth(token)).send({ channel: 'whatsapp', audience: { ...file, sentBefore: 'no' } });
    expect(wa.body.data.total).toBe(4); // counted per channel
    expect(await sentTo(orgId, { ...file, sentBefore: 'no' })).toEqual(['Bina', 'Chetan']);
    expect(await sentTo(orgId, { ...file, sentBefore: 'no' })).toEqual([]); // everyone has it now
    expect(await sentTo(orgId, { ...file, sentBefore: 'yes' })).toEqual(['Ana', 'Bina', 'Chetan', 'Deepa']);
  });
});

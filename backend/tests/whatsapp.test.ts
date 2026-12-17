import crypto from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { MessageModel } from '../src/modules/conversations/message.model';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { IntegrationModel } from '../src/modules/integrations/integration.model';

const realFetch = globalThis.fetch;
let sendResponse: () => { status: number; body: unknown } = () => ({ status: 200, body: { messages: [{ id: `wamid.${crypto.randomUUID()}` }] } });
const graphCalls: { url: string; body?: unknown }[] = [];

/** Test double for the Meta Graph API only. */
const mockGraph = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request | URL, init?: RequestInit) => {
  const url = String(input);
  if (!url.startsWith('https://graph.facebook.com')) return realFetch(input, init);
  graphCalls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (/\/\d+\?fields=display_phone_number/.test(url)) return json(200, { id: '111', display_phone_number: '+1 555 0100', verified_name: 'Test Biz', quality_rating: 'GREEN' });
  if (url.includes('/message_templates')) return json(200, { data: [{ id: 't1', name: 'order_update', language: 'en_US', status: 'APPROVED', category: 'UTILITY', components: [{ type: 'BODY', text: 'Hi {{1}}, your order {{2}} shipped' }] }] });
  if (url.endsWith('/messages')) { const r = sendResponse(); return json(r.status, r.body); }
  return json(404, { error: { message: 'unexpected', code: 100 } });
});

const waitFor = async (fn: () => Promise<boolean>, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error('timeout');
};

const APP_SECRET = 'test-app-secret-123';
const sign = (body: string) => `sha256=${crypto.createHmac('sha256', APP_SECRET).update(body).digest('hex')}`;
const inbound = (pnid: string, from: string, text: string, id = `wamid.in.${crypto.randomUUID()}`) => JSON.stringify({
  object: 'whatsapp_business_account',
  entry: [{ id: 'waba', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: pnid }, contacts: [{ wa_id: from, profile: { name: 'Gita K' } }], messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }],
});
const statusHook = (pnid: string, wamid: string, status: string) => JSON.stringify({
  object: 'whatsapp_business_account',
  entry: [{ id: 'waba', changes: [{ field: 'messages', value: { metadata: { phone_number_id: pnid }, statuses: [{ id: wamid, status, timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: '1' }] } }] }],
});

let spy: ReturnType<typeof mockGraph>;
beforeAll(async () => { spy = mockGraph(); await registerAllJobs(); startWorkers(['whatsapp']); });
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });
beforeEach(() => { sendResponse = () => ({ status: 200, body: { messages: [{ id: `wamid.${crypto.randomUUID()}` }] } }); });

const setup = async () => {
  const org = await registerOrg();
  const pnid = String(Math.floor(Math.random() * 1e12));
  const r = await request(app).put('/api/v1/integrations/whatsapp').set(auth(org.token)).send({ credentials: { accessToken: 'EAAG-test-token-abcdefghijk', appSecret: APP_SECRET }, config: { phoneNumberId: pnid, wabaId: '222' } });
  return { ...org, pnid, connect: r };
};

const postHook = (body: string) => request(app).post('/api/v1/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', sign(body)).send(body);

describe('whatsapp integration', () => {
  it('connects with a live test and never returns secrets', async () => {
    const { token, connect } = await setup();
    expect(connect.status).toBe(200);
    expect(connect.body.data.test.ok).toBe(true);
    expect(connect.body.data.integration.status).toBe('connected');
    expect(JSON.stringify(connect.body)).not.toContain('EAAG-test-token-abcdefghijk');
    expect(JSON.stringify(connect.body)).not.toContain(APP_SECRET);
    const stored = await IntegrationModel.findOne({ _id: connect.body.data.integration.id }).select('+credentials').lean();
    expect(stored?.credentials).not.toContain('EAAG');
    const status = await request(app).get('/api/v1/whatsapp/status').set(auth(token));
    expect(status.body.data.webhook.verifyToken).toHaveLength(32);
  });

  it('verifies webhook subscription with the org verify token', async () => {
    const { token } = await setup();
    const vt = (await request(app).get('/api/v1/whatsapp/status').set(auth(token))).body.data.webhook.verifyToken;
    const ok = await request(app).get(`/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${vt}&hub.challenge=abc123`);
    expect(ok.status).toBe(200);
    expect(ok.text).toBe('abc123');
    const bad = await request(app).get('/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=x');
    expect(bad.status).toBe(403);
  });

  it('rejects unsigned webhooks; processes signed inbound messages; agent reply; status updates', async () => {
    const { token, pnid } = await setup();
    const from = `9779${Math.floor(1e8 + Math.random() * 8e8)}`;
    const body = inbound(pnid, from, 'Hello, do you deliver to Pokhara?');
    const unsigned = await request(app).post('/api/v1/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', 'sha256=deadbeef').send(body);
    expect(unsigned.status).toBe(401);
    expect((await postHook(body)).status).toBe(200);
    expect((await postHook(body)).status).toBe(200); // duplicate delivery
    let customer: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    await waitFor(async () => !!(customer = await CustomerModel.findOne({ phone: `+${from}` }).lean()));
    expect(customer.fullName).toBe('Gita K');
    expect(customer.lastInboundAt).toBeTruthy();
    await waitFor(async () => (await MessageModel.countDocuments({ customerId: customer._id, direction: 'inbound' })) === 1);

    const convos = await request(app).get('/api/v1/conversations?unread=true').set(auth(token));
    expect(convos.body.data).toHaveLength(1);
    const convoId = convos.body.data[0]._id;
    const reply = await request(app).post(`/api/v1/conversations/${convoId}/messages`).set(auth(token)).send({ message: { type: 'text', text: 'Hi {{customer.firstName}}, yes we do!' } });
    expect(reply.status).toBe(201);
    expect(reply.body.data.body).toBe('Hi Gita, yes we do!');
    let sent: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    await waitFor(async () => (sent = await MessageModel.findById(reply.body.data._id).lean())?.status === 'sent');
    const payload = graphCalls.filter((c) => c.url.endsWith('/messages')).at(-1)!.body as { to: string; text: { body: string } };
    expect(payload.to).toBe(from);
    expect(payload.text.body).toBe('Hi Gita, yes we do!');
    const convo = await request(app).get(`/api/v1/conversations/${convoId}`).set(auth(token));
    expect(convo.body.data.mode).toBe('human');

    await postHook(statusHook(pnid, sent.providerMessageId, 'delivered'));
    await waitFor(async () => (await MessageModel.findById(sent._id).lean())?.status === 'delivered');
    await postHook(statusHook(pnid, sent.providerMessageId, 'sent')); // out of order: ignored
    await postHook(statusHook(pnid, sent.providerMessageId, 'read'));
    await waitFor(async () => (await MessageModel.findById(sent._id).lean())?.status === 'read');
  });

  it('enforces the 24h window, idempotency and opt-out keywords', async () => {
    const { token, pnid } = await setup();
    const cust = (await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'No Window', phone: '+12025550199' })).body.data;
    const blocked = await request(app).post('/api/v1/whatsapp/send').set(auth(token)).send({ customerId: cust._id, message: { type: 'text', text: 'hi' } });
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.details.code).toBe('TEMPLATE_REQUIRED');

    await postHook(inbound(pnid, '12025550199', 'hi there'));
    await waitFor(async () => !!(await CustomerModel.findOne({ _id: cust._id, lastInboundAt: { $ne: null } }).lean()));
    const a = await request(app).post('/api/v1/whatsapp/send').set(auth(token)).send({ customerId: cust._id, message: { type: 'text', text: 'one' }, idempotencyKey: 'k-1' });
    const b = await request(app).post('/api/v1/whatsapp/send').set(auth(token)).send({ customerId: cust._id, message: { type: 'text', text: 'one' }, idempotencyKey: 'k-1' });
    expect(a.body.data._id).toBe(b.body.data._id);

    await postHook(inbound(pnid, '12025550199', ' stop '));
    await waitFor(async () => (await CustomerModel.findById(cust._id).lean())?.consent?.whatsapp?.status === 'opted_out');
    const afterStop = await request(app).post('/api/v1/whatsapp/send').set(auth(token)).send({ customerId: cust._id, message: { type: 'text', text: 'promo' } });
    expect(afterStop.status).toBe(422);
    expect(afterStop.body.error.details.code).toBe('OPTED_OUT');
  });

  it('validates templates against synced approvals and fails permanently on provider rejection', async () => {
    const { token } = await setup();
    const cust = (await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Tem Plate', phone: '+12025550142' })).body.data;
    const tpl = { type: 'template', template: { name: 'order_update', language: 'en_US', components: [{ type: 'body', parameters: [{ type: 'text', text: '{{customer.firstName}}' }, { type: 'text', text: 'A-1' }] }] } };
    const notSynced = await request(app).post('/api/v1/whatsapp/send').set(auth(token)).send({ customerId: cust._id, message: tpl });
    expect(notSynced.status).toBe(400);
    const sync = await request(app).post('/api/v1/whatsapp/templates/sync').set(auth(token));
    expect(sync.body.data.synced).toBe(1);
    const wrongVars = await request(app).post('/api/v1/whatsapp/send').set(auth(token)).send({ customerId: cust._id, message: { ...tpl, template: { ...tpl.template, components: [] } } });
    expect(wrongVars.status).toBe(400);
    sendResponse = () => ({ status: 400, body: { error: { message: 'Message Undeliverable', code: 131026 } } });
    const ok = await request(app).post('/api/v1/whatsapp/send').set(auth(token)).send({ customerId: cust._id, message: tpl });
    expect(ok.status).toBe(201);
    let m: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    await waitFor(async () => (m = await MessageModel.findById(ok.body.data._id).lean())?.status === 'failed');
    expect(m.error.code).toBe('131026');
    const sentPayload = graphCalls.filter((c) => c.url.endsWith('/messages')).at(-1)!.body as { template: { components: { parameters: { text: string }[] }[] } };
    expect(sentPayload.template.components[0].parameters[0].text).toBe('Tem');
  });
});

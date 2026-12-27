import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { MessageModel } from '../src/modules/conversations/message.model';
import { WhatsAppTemplateModel } from '../src/modules/whatsapp/whatsapp-template.model';

const realFetch = globalThis.fetch;
const SECRET = 'app-secret-webhook-config';
const sign = (body: string, secret = SECRET) => `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;
let spy: ReturnType<typeof vi.spyOn>;
beforeAll(async () => {
  spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith('https://graph.facebook.com')) return realFetch(input, init);
    return new Response(JSON.stringify(/fields=display_phone_number/.test(url) ? { id: '1', display_phone_number: '+1 555', verified_name: 'Biz' } : { data: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  await registerAllJobs();
  startWorkers(['whatsapp']);
});
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });

const waitFor = async (fn: () => Promise<boolean>, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error('timeout');
};

const connect = async (secret = SECRET) => {
  const org = await registerOrg();
  const pnid = String(Math.floor(Math.random() * 1e12));
  const waba = String(Math.floor(Math.random() * 1e12));
  await request(app).put('/api/v1/integrations/whatsapp').set(auth(org.token)).send({ credentials: { accessToken: 'EAAG-test-token-abcdefghijk', appSecret: secret }, config: { phoneNumberId: pnid, wabaId: waba } }).expect(200);
  const orgId = (await request(app).get('/api/v1/auth/me').set(auth(org.token))).body.data.organization.id as string;
  return { ...org, pnid, waba, orgId };
};
const info = (token: string) => request(app).get('/api/v1/whatsapp/webhook').set(auth(token)).then((r) => r.body.data);
const hook = (path: string, body: string, signature = sign(body)) => request(app).post(path).set('content-type', 'application/json').set('x-hub-signature-256', signature).send(body);
const msg = (pnid: string, waba: string, m: Record<string, unknown>) => JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: waba, changes: [{ field: 'messages', value: { metadata: { phone_number_id: pnid }, contacts: [{ wa_id: '9779812345670', profile: { name: 'Hari' } }], messages: [{ from: '9779812345670', timestamp: String(Math.floor(Date.now() / 1000)), ...m }] } }] }] });

describe('WhatsApp webhook configuration', () => {
  it('verifies with the organization token, records it, and masks the token', async () => {
    const o = await connect();
    let w = await info(o.token);
    expect(w).toMatchObject({ connected: true, callbackUrl: expect.stringMatching(/\/api\/webhooks\/whatsapp$/), appSecretSaved: true, verifiedAt: null, lastReceivedAt: null });
    expect(w.verifyTokenMasked).toMatch(/••••/);
    const full = (await request(app).post('/api/v1/whatsapp/webhook/token/reveal').set(auth(o.token))).body.data.verifyToken as string;
    expect(full.length).toBeGreaterThan(16);
    // The integration list never shows the full token.
    const list = (await request(app).get('/api/v1/integrations').set(auth(o.token))).body.data;
    expect(JSON.stringify(list)).not.toContain(full);

    expect((await request(app).get('/api/webhooks/whatsapp').query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': 'x' })).status).toBe(403);
    const ok = await request(app).get('/api/webhooks/whatsapp').query({ 'hub.mode': 'subscribe', 'hub.verify_token': full, 'hub.challenge': 'chal-123' });
    expect(ok.status).toBe(200);
    expect(ok.text).toBe('chal-123');
    w = await info(o.token);
    expect(w.verifiedAt).toBeTruthy();
    expect(w.verifiedWith).toBe('organization');

    // Regenerate: the old token stops working and Meta must verify again.
    await request(app).post('/api/v1/whatsapp/webhook/token').set(auth(o.token)).expect(200);
    expect((await info(o.token)).verifiedAt).toBeNull();
    expect((await request(app).get('/api/webhooks/whatsapp').query({ 'hub.mode': 'subscribe', 'hub.verify_token': full, 'hub.challenge': 'x' })).status).toBe(403);
  });

  it('receives every message type once, tracks the last webhook, and logs signature errors', async () => {
    const o = await connect();
    const id = () => `wamid.${crypto.randomUUID()}`;
    const bodies = [
      msg(o.pnid, o.waba, { id: id(), type: 'text', text: { body: 'Hello' } }),
      msg(o.pnid, o.waba, { id: id(), type: 'image', image: { id: 'm1', mime_type: 'image/jpeg', caption: 'menu' } }),
      msg(o.pnid, o.waba, { id: id(), type: 'video', video: { id: 'm2', mime_type: 'video/mp4' } }),
      msg(o.pnid, o.waba, { id: id(), type: 'document', document: { id: 'm3', mime_type: 'application/pdf', filename: 'q.pdf' } }),
      msg(o.pnid, o.waba, { id: id(), type: 'audio', audio: { id: 'm4', mime_type: 'audio/ogg' } }),
      msg(o.pnid, o.waba, { id: id(), type: 'location', location: { latitude: 27.7, longitude: 85.3, name: 'Thamel' } }),
      msg(o.pnid, o.waba, { id: id(), type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'b1', title: 'Yes please' } } }),
    ];
    // Both addresses work: the short one and the original /api/v1 one.
    for (const [i, b] of bodies.entries()) expect((await hook(i % 2 ? '/api/v1/webhooks/whatsapp' : '/api/webhooks/whatsapp', b)).status).toBe(200);
    expect((await hook('/api/webhooks/whatsapp', bodies[0]!)).status).toBe(200); // Meta retries: no duplicate
    const orgId = (await request(app).get('/api/v1/auth/me').set(auth(o.token))).body.data.organization.id;
    await waitFor(async () => (await MessageModel.countDocuments({ organizationId: orgId, direction: 'inbound' })) === 7);
    await new Promise((r) => setTimeout(r, 500));
    const saved = await MessageModel.find({ organizationId: orgId, direction: 'inbound' }).lean();
    expect(saved).toHaveLength(7);
    expect(saved.map((m) => m.type).sort()).toEqual(['audio', 'document', 'image', 'interactive', 'location', 'text', 'video']);
    expect(saved.find((m) => m.type === 'location')!.body).toContain('maps.google.com/?q=27.7,85.3');
    expect(saved.find((m) => m.type === 'interactive')!.body).toBe('Yes please');

    let w = await info(o.token);
    expect(w.lastReceivedAt).toBeTruthy();
    expect(w.lastEventType).toBe('message');

    expect((await hook('/api/webhooks/whatsapp', bodies[0]!, sign(bodies[0]!, 'wrong-secret'))).status).toBe(401);
    w = await info(o.token);
    expect(w.errors[0]).toMatchObject({ action: 'webhook.signature_invalid' });
    expect(w.errors[0].message).toMatch(/App Secret/);
  });

  it('rejects a payload whose entries exceed the verifiable limit instead of processing a subset (no cross-tenant injection)', async () => {
    // Attacker: a real tenant that knows its own app secret. Victim: a different tenant with a different secret.
    const attacker = await connect();
    const victim = await connect('victim-app-secret-not-known-to-attacker');
    const id = () => `wamid.${crypto.randomUUID()}`;
    const entryFor = (o: { pnid: string; waba: string }, text: string) => ({
      id: o.waba,
      changes: [{ field: 'messages', value: { metadata: { phone_number_id: o.pnid }, contacts: [{ wa_id: '9779800000001', profile: { name: 'X' } }], messages: [{ from: '9779800000001', timestamp: String(Math.floor(Date.now() / 1000)), id: id(), type: 'text', text: { body: text } }] } }],
    });
    // 50 signable entries for the attacker's own number, then ONE extra entry targeting the victim's number —
    // past the verifiable window. Signed with the attacker's secret. On the old code the worker processed the
    // unverified 51st entry (injecting into the victim); now the whole over-size payload is rejected.
    const entry = [];
    for (let i = 0; i < 50; i++) entry.push(entryFor(attacker, `a${i}`));
    entry.push(entryFor(victim, 'INJECTED'));
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry });
    expect((await hook('/api/webhooks/whatsapp', body, sign(body, SECRET))).status).toBe(401);
    await new Promise((r) => setTimeout(r, 800));
    expect(await MessageModel.countDocuments({ organizationId: victim.orgId, direction: 'inbound' })).toBe(0);
    expect(await MessageModel.countDocuments({ organizationId: attacker.orgId, direction: 'inbound' })).toBe(0);
  });

  it('saves every message in one delivery (bulk replies are not limited by the entry/change caps)', async () => {
    // The real "5,000 replies" shape: many customer messages batched inside one change's value.messages[].
    const o = await connect();
    const n = 30;
    const messages = Array.from({ length: n }, (_, i) => ({ from: '9779800000002', timestamp: String(Math.floor(Date.now() / 1000)), id: `wamid.${crypto.randomUUID()}`, type: 'text', text: { body: `reply ${i}` } }));
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: o.waba, changes: [{ field: 'messages', value: { metadata: { phone_number_id: o.pnid }, contacts: [{ wa_id: '9779800000002', profile: { name: 'Bulk' } }], messages } }] }] });
    expect((await hook('/api/webhooks/whatsapp', body)).status).toBe(200);
    await waitFor(async () => (await MessageModel.countDocuments({ organizationId: o.orgId, direction: 'inbound' })) === n);
    expect(await MessageModel.countDocuments({ organizationId: o.orgId, direction: 'inbound' })).toBe(n);
  });

  it('accepts template review events for the right account (found by WABA id, signed with its app secret)', async () => {
    const o = await connect();
    const orgId = (await request(app).get('/api/v1/auth/me').set(auth(o.token))).body.data.organization.id;
    await WhatsAppTemplateModel.create({ organizationId: orgId, name: `t${Date.now()}`, language: 'en_US', category: 'UTILITY', status: 'PENDING', providerId: `p${Date.now()}`, source: 'meta' });
    const t = await WhatsAppTemplateModel.findOne({ organizationId: orgId }).lean();
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: o.waba, changes: [{ field: 'message_template_status_update', value: { event: 'APPROVED', message_template_id: t!.providerId, message_template_name: t!.name, message_template_language: 'en_US', reason: 'NONE' } }] }] });
    expect((await hook('/api/webhooks/whatsapp', body)).status).toBe(200);
    await waitFor(async () => (await WhatsAppTemplateModel.findById(t!._id).lean())!.status === 'APPROVED');
    expect((await info(o.token)).lastEventType).toBe('message_template_status_update');
  });
});

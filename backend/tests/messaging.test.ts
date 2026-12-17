import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, uniq } from './helpers';
import { registerAllJobs } from '../src/jobs';

const realFetch = globalThis.fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
let spy: ReturnType<typeof vi.spyOn>;
beforeAll(async () => {
  await registerAllJobs();
  // Resend HTTP API double only (tests never call real providers).
  spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith('https://api.resend.com')) return realFetch(input, init);
    if (url.endsWith('/domains')) return json(200, { data: [{ id: 'd1', name: 'shop.dev', status: 'verified' }] });
    return json(200, { id: crypto.randomUUID() });
  });
});
afterAll(() => spy.mockRestore());

describe('messaging (setup guide, test send, history)', () => {
  it('reports setup progress from real data', async () => {
    const { token } = await registerOrg();
    const r = await request(app).get('/api/v1/messaging/setup').set(auth(token)).expect(200);
    expect(r.body.data.total).toBe(8);
    expect(r.body.data.done).toBe(0);
    expect(r.body.data.steps.map((s: { key: string }) => s.key)).toContain('whatsapp');
  });

  it('sends a test email to the tester and shows it in history', async () => {
    const { token } = await registerOrg();
    await request(app).put('/api/v1/integrations/resend').set(auth(token)).send({ credentials: { apiKey: 're_test_123456789' }, config: { fromEmail: `hi${uniq()}@shop.dev` } }).expect(200);
    const me = `me${uniq()}@example.com`;
    const r = await request(app).post('/api/v1/messaging/test').set(auth(token)).send({ channel: 'email', to: me, email: { subject: 'Hello', html: '<p>Hi {{customer.firstName|there}}</p>' } }).expect(200);
    expect(r.body.data.messageId).toMatch(/^[a-f0-9]{24}$/);
    const s = await request(app).get(`/api/v1/messaging/test/${r.body.data.messageId}`).set(auth(token)).expect(200);
    expect(['queued', 'sent']).toContain(s.body.data.status);
    const h = await request(app).get('/api/v1/messaging/history?search=' + encodeURIComponent(me)).set(auth(token)).expect(200);
    expect(h.body.data).toHaveLength(1);
    expect(h.body.data[0].customerId.email).toBe(me);
    expect(h.body.data[0].subject).toBe('Hello');
  });

  it('rejects a bad phone number with a helpful message', async () => {
    const { token } = await registerOrg();
    const r = await request(app).post('/api/v1/messaging/test').set(auth(token)).send({ channel: 'whatsapp', to: '123', whatsapp: { type: 'template', template: { name: 'hello_world', language: 'en_US' } } }).expect(400);
    expect(r.body.error.message).toMatch(/country code/);
  });
  it('turns a ready-made automation on and off with one switch', async () => {
    const { token } = await registerOrg();
    const list = await request(app).get('/api/v1/automation/simple').set(auth(token)).expect(200);
    expect(list.body.data.automations.length).toBeGreaterThan(0);
    const on = await request(app).post('/api/v1/automation/simple/failed-automation-alert').set(auth(token)).send({ on: true }).expect(200);
    expect(on.body.data.automations.find((a: { key: string }) => a.key === 'failed-automation-alert').on).toBe(true);
    const off = await request(app).post('/api/v1/automation/simple/failed-automation-alert').set(auth(token)).send({ on: false }).expect(200);
    expect(off.body.data.automations.find((a: { key: string }) => a.key === 'failed-automation-alert').on).toBe(false);
    // Turning it on again reuses the same workflow (no duplicates).
    await request(app).post('/api/v1/automation/simple/failed-automation-alert').set(auth(token)).send({ on: true }).expect(200);
    const wfs = await request(app).get('/api/v1/automation/workflows').set(auth(token)).expect(200);
    expect(wfs.body.data.filter((w: { templateKey?: string }) => w.templateKey === 'failed-automation-alert')).toHaveLength(1);
  });
});

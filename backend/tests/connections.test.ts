import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, uniq } from './helpers';
import { registerAllJobs } from '../src/jobs';

const realFetch = globalThis.fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
let spy: ReturnType<typeof vi.spyOn>;
beforeAll(async () => {
  await registerAllJobs();
  // Resend HTTP API double only.
  spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) =>
    String(input).startsWith('https://api.resend.com') ? json(200, { data: [{ id: 'd1', name: 'shop.dev', status: 'verified' }] }) : realFetch(input, init));
});
afterAll(() => spy.mockRestore());

describe('connections (simple forms)', () => {
  it('catalog gives every provider plain steps, typed fields and presets where useful', async () => {
    const { token } = await registerOrg();
    const r = await request(app).get('/api/v1/integrations/catalog').set(auth(token)).expect(200);
    const byKey = Object.fromEntries((r.body.data as { provider: string }[]).map((d) => [d.provider, d])) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    for (const p of ['openai', 'whatsapp', 'smtp', 'resend', 'ses', 'mailbox', 'facebook', 'instagram', 'linkedin', 'n8n']) expect(byKey[p].steps.length, p).toBeGreaterThan(0);
    // OpenAI: only the key is a main field; models etc. are optional extras.
    expect(byKey.openai.fields.filter((f: { advanced?: boolean }) => !f.advanced).map((f: { key: string }) => f.key)).toEqual(['apiKey']);
    // SMTP: technical server fields are hidden behind presets.
    expect(byKey.smtp.fields.filter((f: { advanced?: boolean }) => !f.advanced).map((f: { key: string }) => f.key)).toEqual(['fromEmail', 'password', 'fromName']);
    expect(byKey.smtp.presets.map((p: { key: string }) => p.key)).toContain('gmail');
    expect(byKey.mailbox.category).toBe('inbox');
    expect(byKey.ses.fields.find((f: { key: string }) => f.key === 'region').type).toBe('select');
  });

  it('names multi-account connections automatically (no "account key" to type)', async () => {
    const { token } = await registerOrg();
    const from = `hello${uniq()}@shop.dev`;
    const r = await request(app).put('/api/v1/integrations/resend').set(auth(token)).send({ credentials: { apiKey: 're_test_123456789' }, config: { fromEmail: from.toUpperCase(), fromName: 'Shop' } }).expect(200);
    expect(r.body.data.test.ok).toBe(true);
    expect(r.body.data.integration.accountKey).toBe(from);
    // Editing keeps the same account (the UI sends the existing key back).
    const again = await request(app).put('/api/v1/integrations/resend').set(auth(token)).send({ accountKey: from, config: { fromName: 'Shop 2' } }).expect(200);
    expect(again.body.data.integration.accountKey).toBe(from);
    const list = await request(app).get('/api/v1/integrations').set(auth(token)).expect(200);
    expect(list.body.data.filter((i: { provider: string }) => i.provider === 'resend')).toHaveLength(1);
  });

  it('explains clearly what is missing', async () => {
    const { token } = await registerOrg();
    const r = await request(app).put('/api/v1/integrations/smtp').set(auth(token)).send({ credentials: { password: 'x' }, config: { fromEmail: 'a@b.dev' } });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toBe('SMTP server is required');
  });
  it('refuses Resend with a gmail.com sender and explains why', async () => {
    const { token } = await registerOrg();
    const r = await request(app).put('/api/v1/integrations/resend').set(auth(token)).send({ credentials: { apiKey: 're_test_123456789' }, config: { fromEmail: `me${uniq()}@gmail.com` } });
    expect(JSON.stringify(r.body)).toMatch(/cannot send from @gmail\.com/);
  });
});

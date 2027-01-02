import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { env } from '../src/config/env';

const realFetch = globalThis.fetch;
const realUrl = env.API_PUBLIC_URL;
const CALLBACK = 'https://api.example.com/api/webhooks/whatsapp';
const TOKEN = 'EAAG-test-token-abcdefghijk';
let calls: { method: string; path: string; bearer: string; body?: Record<string, string> }[] = [];
let current: unknown[] = [];
/** A field Meta no longer lets this app subscribe to. */
let refused = '';
let spy: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith('https://graph.facebook.com')) return realFetch(input, init);
    const path = url.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+/, '');
    const method = init?.method ?? 'GET';
    calls.push({ method, path, bearer: (init?.headers as Record<string, string>).Authorization!, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (refused && method === 'POST' && path === '/777/subscriptions' && calls.at(-1)!.body!.fields!.split(',').includes(refused)) return new Response(JSON.stringify({ error: { message: 'Invalid parameter', code: 100 } }), { status: 400, headers: { 'content-type': 'application/json' } });
    const data = path.includes('fields=display_phone_number') ? { id: '1', display_phone_number: '+1 555', verified_name: 'Test Number' }
      : path.startsWith('/debug_token') ? { data: { app_id: '777' } }
      : path === '/777/subscriptions' && method === 'GET' ? { data: current } : { success: true };
    return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  await registerAllJobs();
});
afterAll(() => { spy.mockRestore(); env.API_PUBLIC_URL = realUrl; });
beforeEach(() => { calls = []; current = []; refused = ''; env.API_PUBLIC_URL = 'https://api.example.com'; });

const connect = async () => {
  const org = await registerOrg();
  await request(app).put('/api/v1/integrations/whatsapp').set(auth(org.token)).send({ credentials: { accessToken: TOKEN, appSecret: 'shh-secret' }, config: { phoneNumberId: String(Math.floor(Math.random() * 1e12)), wabaId: '4242' } }).expect(200);
  return org;
};
const press = (token: string, body = {}) => request(app).post('/api/v1/whatsapp/webhook/connect').set(auth(token)).send(body);
const posts = () => calls.filter((c) => c.method === 'POST');

describe('automatic WhatsApp webhook setup', () => {
  it('saving the connection links the app to the account and sets the callback with the organization token', async () => {
    const o = await connect();
    expect(posts().map((c) => c.path)).toEqual(['/4242/subscribed_apps', '/777/subscriptions']);
    expect(posts()[0]!.bearer).toBe(`Bearer ${TOKEN}`);
    expect(posts()[1]!.bearer).toBe('Bearer 777|shh-secret');
    const verifyToken = (await request(app).post('/api/v1/whatsapp/webhook/token/reveal').set(auth(o.token))).body.data.verifyToken;
    expect(posts()[1]!.body).toEqual({ object: 'whatsapp_business_account', callback_url: CALLBACK, verify_token: verifyToken, fields: 'messages,message_template_status_update' });
  });

  it('never takes over another callback address without confirmation, and keeps its extra fields', async () => {
    current = [{ object: 'whatsapp_business_account', callback_url: 'https://other.example.com/hook', fields: [{ name: 'messages' }, { name: 'account_update' }] }];
    const o = await connect();
    expect(posts().map((c) => c.path)).toEqual(['/4242/subscribed_apps']);
    expect((await press(o.token)).body.data).toMatchObject({ connected: false, otherUrl: 'https://other.example.com/hook' });
    expect((await press(o.token, { replace: true })).body.data).toMatchObject({ connected: true, callbackUrl: CALLBACK });
    expect(posts().at(-1)!.body!.fields).toBe('messages,account_update,message_template_status_update');
  });

  it('still connects when Meta refuses one of the fields the app had before', async () => {
    current = [{ object: 'whatsapp_business_account', callback_url: CALLBACK, fields: [{ name: 'messages' }, { name: 'old_field' }] }];
    const o = await connect();
    refused = 'old_field';
    expect((await press(o.token)).body.data).toMatchObject({ connected: true });
    expect(posts().at(-1)!.body!.fields).toBe('messages,message_template_status_update');
  });

  it('on localhost the connection still saves, and the button says what is missing', async () => {
    env.API_PUBLIC_URL = 'http://localhost:4000';
    const o = await connect();
    expect(posts().map((c) => c.path)).toEqual(['/4242/subscribed_apps']);
    const r = await press(o.token);
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/API_PUBLIC_URL/);
  });

  it("recognizes Meta's test number before any message fails", async () => {
    const o = await connect();
    expect((await request(app).get('/api/v1/whatsapp/health').set(auth(o.token))).body.data).toMatchObject({ testNumberLikely: true, testNumberRefusals: 0 });
  });
});

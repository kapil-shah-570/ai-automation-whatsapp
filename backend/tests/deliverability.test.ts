import crypto from 'node:crypto';
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { MessageModel } from '../src/modules/conversations/message.model';
import { CampaignModel } from '../src/modules/campaigns/campaign.model';
import { IntegrationModel } from '../src/modules/integrations/integration.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { finalizeRunningCampaigns, releaseHeldMessages } from '../src/modules/campaigns/campaigns.service';
import { checkEmailContent, checkSenderDomain, dailyCapFor, daysToSend, dnsResolver, WARMUP_SCHEDULE } from '../src/modules/email/sending/deliverability';
import { getQueue, QUEUES } from '../src/queue/queues';

const realFetch = globalThis.fetch;
const resendSends: string[] = [];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** Test double for the Resend HTTP API only. */
const mockResend = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (!url.startsWith('https://api.resend.com')) return realFetch(input, init);
  if (url.endsWith('/domains')) return json(200, { data: [{ id: 'd1', name: 'shop.test', status: 'verified' }] });
  if (url.endsWith('/emails')) { resendSends.push(JSON.parse(String(init!.body)).to); return json(200, { id: crypto.randomUUID() }); }
  return json(404, {});
});

/** Fake DNS zone for checkSenderDomain. */
const zone = (records: Record<string, { txt?: string[]; mx?: string[]; cname?: string[] }>) => {
  const miss = () => Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' });
  vi.spyOn(dnsResolver, 'txt').mockImplementation(async (n) => { if (records[n]?.txt) return records[n]!.txt!; throw miss(); });
  vi.spyOn(dnsResolver, 'mx').mockImplementation(async (n) => { if (records[n]?.mx) return records[n]!.mx!; throw miss(); });
  vi.spyOn(dnsResolver, 'cname').mockImplementation(async (n) => { if (records[n]?.cname) return records[n]!.cname!; throw miss(); });
};
const status = (r: { checks: { key: string; status: string }[] }, key: string) => r.checks.find((c) => c.key === key)?.status;

let spy: ReturnType<typeof mockResend>;
beforeAll(async () => { spy = mockResend(); await registerAllJobs(); startWorkers(['email', 'campaigns', 'notifications']); });
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });
afterEach(() => { vi.mocked(dnsResolver.txt).mockRestore?.(); vi.mocked(dnsResolver.mx).mockRestore?.(); vi.mocked(dnsResolver.cname).mockRestore?.(); });

describe('sender domain check', () => {
  it('passes a correctly set up Resend domain (SPF on send.<domain>, DKIM, DMARC, MX)', async () => {
    zone({
      'send.shop.test': { txt: ['v=spf1 include:amazonses.com ~all'] },
      'resend._domainkey.shop.test': { txt: ['p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQ'] },
      '_dmarc.shop.test': { txt: ['v=DMARC1; p=quarantine; rua=mailto:d@shop.test'] },
      'shop.test': { txt: ['google-site-verification=x'], mx: ['mx1.shop.test'] },
    });
    const r = await checkSenderDomain('hello@shop.test', 'resend');
    expect(r.overall).toBe('pass');
    expect(['spf', 'dkim', 'dmarc', 'mx'].map((k) => status(r, k))).toEqual(['pass', 'pass', 'pass', 'pass']);
  });

  it('fails a missing DMARC record, duplicate SPF and a missing DKIM key, each with a fix', async () => {
    zone({ 'shop.test': { txt: ['v=spf1 include:_spf.google.com ~all', 'v=spf1 a ~all'], mx: ['aspmx.l.google.com'] } });
    const r = await checkSenderDomain('hello@shop.test', 'smtp', { host: 'smtp.gmail.com' });
    expect(r.overall).toBe('fail');
    expect(status(r, 'spf')).toBe('fail');
    expect(status(r, 'dkim')).toBe('fail');
    expect(status(r, 'dmarc')).toBe('fail');
    expect((r.checks.find((c) => c.key === 'dmarc') as { fix?: string }).fix).toContain('_dmarc.shop.test');
  });

  it('treats p=none DMARC as a warning and an SPF that omits the provider as a warning', async () => {
    zone({ 'shop.test': { txt: ['v=spf1 include:mailgun.org ~all'], mx: ['mx.shop.test'] }, '_dmarc.shop.test': { txt: ['v=DMARC1; p=none'] }, 'zmail._domainkey.shop.test': { cname: ['x.zoho.com'] } });
    const r = await checkSenderDomain('hi@shop.test', 'smtp', { host: 'smtp.zoho.com' });
    expect(status(r, 'spf')).toBe('warn');
    expect(status(r, 'dkim')).toBe('pass');
    expect(status(r, 'dmarc')).toBe('warn');
    expect(r.overall).toBe('warn');
  });

  it('rejects bulk email "from" a free mailbox domain through another service', async () => {
    zone({});
    const r = await checkSenderDomain('shop@gmail.com', 'resend');
    expect(r.overall).toBe('fail');
    expect(r.checks[0]!.key).toBe('own_domain');
  });
});

describe('spam content check', () => {
  it('rates a plain, personal email as good', () => {
    const r = checkEmailContent({ subject: 'Your table for Friday, {{firstName}}', html: '<p>Hi {{firstName}},</p><p>We saved a table by the window for Friday at 7pm. Reply to this email if the time does not work for you and we will find another slot.</p><p>See the <a href="https://www.cafe.test/menu">new menu</a>.</p>' });
    expect(r.level).toBe('good');
    expect(r.issues.filter((i) => i.severity !== 'low')).toEqual([]);
  });

  it('flags caps, "!!", spam words, link shorteners, scripts and look-alike links', () => {
    const r = checkEmailContent({ subject: 'FREE MONEY WINNER!!', html: '<p>Act now! 100% free, guaranteed. <a href="https://bit.ly/x">Click here</a> <a href="https://evil.test/login">www.mybank.com</a></p><script>x()</script>' });
    expect(r.level).toBe('risky');
    const text = r.issues.map((i) => i.message).join('\n');
    expect(text).toMatch(/CAPITAL/);
    expect(text).toMatch(/repeated "!"/);
    expect(text).toMatch(/"act now"/);
    expect(text).toMatch(/link shortener/);
    expect(text).toMatch(/phishing/);
    expect(text).toMatch(/scripts/);
  });

  it('does not flag a visible address that matches its own link', () => {
    const r = checkEmailContent({ subject: 'Hello {{firstName}}', html: '<p>Visit us any time this week.</p><p><a href="https://shop.cafe.test/x">cafe.test</a></p>'.repeat(3) });
    expect(r.issues.some((i) => /phishing/.test(i.message))).toBe(false);
  });
});

describe('daily caps and warm-up', () => {
  const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n, 12));
  it('ramps the warm-up schedule and respects the smallest limit', () => {
    const cfg = { warmup: true, warmupStartedAt: '2026-01-01' };
    expect(dailyCapFor('resend', cfg, day(0)).cap).toBe(50);
    expect(dailyCapFor('resend', cfg, day(5)).cap).toBe(WARMUP_SCHEDULE[5]);
    expect(dailyCapFor('resend', cfg, day(400)).cap).toBeNull(); // warm-up finished, no limit set
    expect(dailyCapFor('resend', { ...cfg, dailyLimit: 300 }, day(10))).toMatchObject({ cap: 300 });
    expect(dailyCapFor('smtp', { host: 'smtp.gmail.com', fromEmail: 'me@gmail.com' }).cap).toBe(450);
    expect(dailyCapFor('smtp', { host: 'smtp.gmail.com', fromEmail: 'me@shop.test', dailyLimit: 5000 }).cap).toBe(5000); // owner's own limit wins over the host default
    expect(daysToSend(5000, 'resend', cfg, 0, day(0))).toBe(9); // 50+100+…+1500 = 4,450 after 8 days; day 9 (2,000) passes 5,000
    expect(daysToSend(5000, 'ses', {}, 0)).toBe(1);
  });

  it('sends up to the daily limit and holds the rest until tomorrow, starting warm-up on first send', async () => {
    const org = await registerOrg();
    await request(app).patch('/api/v1/organizations/current').set(auth(org.token)).send({ settings: { approvals: { bulkEmail: false } } }).expect(200);
    const conn = await request(app).put('/api/v1/integrations/resend').set(auth(org.token)).send({ credentials: { apiKey: 're_test_key_123456' }, config: { fromEmail: 'hello@shop.test', warmup: true, dailyLimit: 2 } });
    expect(conn.status).toBe(200);
    const ids: string[] = [];
    for (const n of [1, 2, 3]) ids.push((await request(app).post('/api/v1/customers').set(auth(org.token)).send({ fullName: `C${n}`, email: `c${n}-${crypto.randomUUID()}@x.test`, consent: { email: { status: 'opted_in' } } })).body.data._id);
    const c = await request(app).post('/api/v1/campaigns').set(auth(org.token)).send({ name: 'Warm', channel: 'email', audience: { type: 'customers', customerIds: ids }, content: { email: { subject: 'Hi {{firstName}}', html: '<p>Hello there, a short update from us.</p>' } }, respectQuietHours: false, throttlePerMinute: 1000 });
    await request(app).post(`/api/v1/campaigns/${c.body.data._id}/launch`).set(auth(org.token)).send({}).expect(200);
    const sent = () => MessageModel.countDocuments({ campaignId: c.body.data._id, status: 'sent' });
    const held = () => MessageModel.countDocuments({ campaignId: c.body.data._id, status: 'queued', 'interactive.deferredUntil': { $exists: true } });
    const end = Date.now() + 15000;
    while (Date.now() < end && ((await sent()) < 2 || (await held()) < 1)) await new Promise((r) => setTimeout(r, 200));
    expect(await sent()).toBe(2);
    expect(await held()).toBe(1);
    const m = await MessageModel.findOne({ campaignId: c.body.data._id, status: 'queued' }).lean();
    expect(new Date((m!.interactive as { deferredUntil: string }).deferredUntil).getTime()).toBeGreaterThan(Date.now() + 60_000);
    const integ = await IntegrationModel.findOne({ provider: 'resend', accountKey: 'hello@shop.test', organizationId: org.user.organizationId ?? (await CampaignModel.findById(c.body.data._id).lean())!.organizationId }).lean();
    expect((integ!.config as { warmupStartedAt?: string }).warmupStartedAt).toBe(new Date().toISOString().slice(0, 10));

    // the pre-send check reports the allowance
    const check = await request(app).post('/api/v1/email/deliverability/check').set(auth(org.token)).send({ subject: 'Hi {{firstName}}', html: '<p>Hello there, a short update from us this week.</p>', audienceSize: 10 });
    expect(check.status).toBe(200);
    expect(check.body.data.sender.capacity).toMatchObject({ dailyCap: 2, sentToday: 2, remainingToday: 0 });
    expect(check.body.data.sender.capacity.daysNeeded).toBeGreaterThan(1);
    expect(check.body.data.content.level).toBe('good');
  });
});

describe('campaign reputation guard', () => {
  it('auto-pauses a campaign whose bounce rate passes 5%, holds queued mail, and releases it on resume', async () => {
    const org = await registerOrg();
    await request(app).put('/api/v1/integrations/resend').set(auth(org.token)).send({ credentials: { apiKey: 're_test_key_123456' }, config: { fromEmail: 'hello@shop.test' } }).expect(200);
    const cust = (await request(app).post('/api/v1/customers').set(auth(org.token)).send({ fullName: 'Q', email: `q-${crypto.randomUUID()}@x.test`, consent: { email: { status: 'opted_in' } } })).body.data;
    const orgId = cust.organizationId as string;
    const camp = await CampaignModel.create({ organizationId: orgId, name: 'Bouncy', channel: 'email', status: 'running', audience: { type: 'all' }, content: { email: { subject: 's', html: '<p>b</p>' } }, throttlePerMinute: 1000 });
    const base = { organizationId: orgId, conversationId: camp._id, customerId: cust._id, channel: 'email', direction: 'outbound', type: 'email', campaignId: camp._id, source: 'campaign', subject: 's', body: '<p>b</p>' } as const;
    await MessageModel.insertMany([
      ...Array.from({ length: 110 }, () => ({ ...base, status: 'sent' })),
      ...Array.from({ length: 10 }, () => ({ ...base, status: 'failed', error: { code: 'BOUNCED', message: 'Hard bounce' } })),
    ]);
    const queued = await MessageModel.create({ ...base, status: 'queued', interactive: { provider: 'resend', accountKey: 'hello@shop.test', purpose: 'marketing' } });

    await finalizeRunningCampaigns();
    const paused = await CampaignModel.findById(camp._id).lean();
    expect(paused!.status).toBe('paused');
    expect(paused!.autoPaused?.reason).toMatch(/10 emails came back undelivered/);
    const end = Date.now() + 8000;
    while (Date.now() < end && !(await NotificationModel.exists({ organizationId: orgId, title: /paused automatically/ }))) await new Promise((r) => setTimeout(r, 150));
    expect(await NotificationModel.exists({ organizationId: orgId, title: /paused automatically/ })).toBeTruthy();

    // a send job that fires while paused leaves the message queued
    const before = resendSends.length;
    await getQueue(QUEUES.email).add('send', { organizationId: orgId, messageId: String(queued._id) }, { jobId: `email-${queued._id}` });
    await new Promise((r) => setTimeout(r, 1500));
    expect((await MessageModel.findById(queued._id).lean())!.status).toBe('queued');
    expect(resendSends.length).toBe(before);

    // resume releases it
    await CampaignModel.updateOne({ _id: camp._id }, { status: 'running' });
    expect((await releaseHeldMessages({ organizationId: orgId, campaignId: String(camp._id) })).released).toBe(1);
    const end2 = Date.now() + 8000;
    while (Date.now() < end2 && (await MessageModel.findById(queued._id).lean())!.status === 'queued') await new Promise((r) => setTimeout(r, 150));
    expect((await MessageModel.findById(queued._id).lean())!.status).toBe('sent');
  });

  it('pauses at a 0.3% spam-complaint rate even when bounces are low', async () => {
    const org = await registerOrg();
    const cust = (await request(app).post('/api/v1/customers').set(auth(org.token)).send({ fullName: 'Z', email: `z-${crypto.randomUUID()}@x.test` })).body.data;
    const camp = await CampaignModel.create({ organizationId: cust.organizationId, name: 'Spammy', channel: 'email', status: 'running', audience: { type: 'all' }, content: { email: { subject: 's', html: 'b' } } });
    const base = { organizationId: cust.organizationId, conversationId: camp._id, customerId: cust._id, channel: 'email', direction: 'outbound', type: 'email', campaignId: camp._id, source: 'campaign' } as const;
    await MessageModel.insertMany([
      ...Array.from({ length: 497 }, () => ({ ...base, status: 'delivered' })),
      ...Array.from({ length: 3 }, () => ({ ...base, status: 'delivered', interactive: { complained: true } })),
      { ...base, status: 'queued' },
    ]);
    await finalizeRunningCampaigns();
    const c = await CampaignModel.findById(camp._id).lean();
    expect(c!.status).toBe('paused');
    expect(c!.autoPaused?.reason).toMatch(/marked this email as spam/);
  });
});

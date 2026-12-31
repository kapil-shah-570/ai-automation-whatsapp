import type { Job } from 'bullmq';
import { simpleParser } from 'mailparser';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, auth, registerOrg, uniq } from './helpers';
import { env } from '../src/config/env';
import { redis } from '../src/database/redis';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { MessageModel } from '../src/modules/conversations/message.model';
import { IntegrationModel } from '../src/modules/integrations/integration.model';
import { deliverEmail, queueEmail } from '../src/modules/email/sending/email.service';
import { checkContacts, checkWaitingContacts } from '../src/modules/email/health/contact-check.service';
import { checkDomain, isBadRecipient, judgeAddress, likelyDomain, mailDns } from '../src/modules/email/health/email-check';
import { processEmailWebhook } from '../src/modules/email/tracking/email.webhooks';
import { applyBounce, parseBounce } from '../src/modules/email/receiving/bounce';
import { suppress } from '../src/modules/suppressions/suppression.model';
import { encryptJson } from '../src/common/utils/crypto';

const dnsError = (code: string) => Object.assign(new Error(code), { code });
let online = true;
/** good*.test has a mail server, dead*.test does not exist, web*.test only has a website, slow*.test does not answer. */
const fakeMx = async (d: string) => {
  if (!online) throw dnsError('ECONNREFUSED');
  if (d === 'gmail.com' || d.startsWith('good')) return ['mx.test'];
  if (d.startsWith('never')) return [''];
  if (d.startsWith('web')) throw dnsError('ENODATA');
  if (d.startsWith('slow')) throw dnsError('ETIMEOUT');
  throw dnsError('ENOTFOUND');
};
const realFetch = globalThis.fetch;
let sent: { html: string; to: string[] }[] = [];
let answer: { status: number; body: unknown } | null = null;
const publicUrl = env.API_PUBLIC_URL;
beforeAll(() => {
  Object.assign(env, { EMAIL_CHECK_DNS: true });
  vi.spyOn(mailDns, 'mx').mockImplementation(fakeMx);
  vi.spyOn(mailDns, 'a').mockImplementation(async (d) => { if (d.startsWith('web')) return ['1.2.3.4']; throw dnsError('ENOTFOUND'); });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    if (!String(input).startsWith('https://api.resend.com')) return realFetch(input, init);
    sent.push(JSON.parse(String(init!.body)));
    const a = answer ?? { status: 200, body: { id: uniq() } };
    return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } });
  });
});
afterAll(() => { vi.restoreAllMocks(); Object.assign(env, { EMAIL_CHECK_DNS: false, API_PUBLIC_URL: publicUrl }); });
beforeEach(async () => { sent = []; answer = null; online = true; });

const setup = async () => {
  const org = await registerOrg();
  const orgId = String(org.user.organizationId);
  await IntegrationModel.create({ organizationId: orgId, provider: 'resend', accountKey: 'hello@shop.test', status: 'connected', credentials: encryptJson({ apiKey: 're_x' }), config: { fromEmail: 'hello@shop.test' } });
  const contact = async (domain: string, over: Record<string, unknown> = {}) => CustomerModel.create({ organizationId: orgId, fullName: 'Ria', email: `ria${uniq()}@${domain}`, consent: { email: { status: 'opted_in' } }, ...over });
  const check = async (c: { _id: unknown }) => { await checkContacts(orgId, [(await CustomerModel.findById(c._id).lean())!]); return (await CustomerModel.findById(c._id).lean())!.emailCheck; };
  const queue = async (c: { _id: unknown }, over: Partial<Parameters<typeof queueEmail>[0]> = {}) => (await queueEmail({ organizationId: orgId, customerId: String(c._id), subject: 'Hello', html: '<p>Hi</p>', source: 'campaign', ...over })).message!;
  const deliver = (id: unknown) => deliverEmail({ data: { organizationId: orgId, messageId: String(id) }, attemptsMade: 0, opts: { attempts: 1 }, updateData: async () => undefined } as unknown as Job<never>);
  const message = async (id: unknown) => (await MessageModel.findById(id).lean())!;
  return { ...org, orgId, token: auth(org.token), contact, check, queue, deliver, message };
};

describe('judging an address without writing to it', () => {
  it('finds dead domains, typing mistakes and throw-away addresses', async () => {
    const s = async (e: string) => (await judgeAddress(e)).status;
    expect(await s('a@gmail.com')).toBe('ok');
    expect(await s(`a@good${uniq()}.test`)).toBe('ok');
    expect(await s(`a@dead${uniq()}.test`)).toBe('bad');
    expect(await s(`a@never${uniq()}.test`)).toBe('bad');
    expect(await s(`a@web${uniq()}.test`)).toBe('risky');
    expect(await s(`a@slow${uniq()}.test`)).toBe('unknown');
    expect(await s('a@mailinator.com')).toBe('risky');
    expect(await judgeAddress('sam@gmial.com')).toMatchObject({ status: 'bad', suggestion: 'sam@gmail.com' });
    expect(likelyDomain('shop.con')).toBe('shop.com');
    expect(likelyDomain('gmial.con')).toBe('gmail.com');
    expect(likelyDomain('gmx.com')).toBeUndefined();
  });

  it('never calls an address bad because this server has no internet', async () => {
    online = false;
    const d = `dead${uniq()}.test`;
    expect(await checkDomain(d)).toBe('unknown');
    await redis().del(`mail-domain:${d}`);
  });

  it('tells a missing person apart from other refusals', () => {
    expect(isBadRecipient('550 5.1.1 The email account that you tried to reach does not exist')).toBe(true);
    expect(isBadRecipient('550 No such user here')).toBe(true);
    expect(isBadRecipient('550 5.7.1 Message rejected as spam')).toBe(false);
    expect(isBadRecipient('550 5.1.0 Sender address rejected: User unknown')).toBe(false);
    expect(isBadRecipient('535 Invalid login')).toBe(false);
  });
});

describe('contacts', () => {
  it('learns from what happened before', async () => {
    const { orgId, contact, check, queue } = await setup();
    const good = await contact(`good${uniq()}.test`);
    expect((await check(good))!.status).toBe('ok');
    const m = await queue(good);
    await MessageModel.updateOne({ _id: m._id }, { status: 'sent', providerMessageId: `resend:${m._id}` });
    await processEmailWebhook({ organizationId: orgId, provider: 'resend', events: [{ providerMessageId: `resend:${m._id}`, kind: 'delivered', at: new Date().toISOString() }] });
    expect((await CustomerModel.findById(good._id).lean())!.emailCheck!.status).toBe('verified');
    expect((await check(good))!.status).toBe('verified');
    // An older bounce, from before this check existed.
    const old = await contact(`good${uniq()}.test`);
    await suppress(orgId, 'email', old.email!, 'hard_bounce', '550 no such user');
    expect(await check(old)).toMatchObject({ status: 'bad', reason: expect.stringContaining('550 no such user') });
  });

  it('checks new contacts by itself, and again when the address is corrected', async () => {
    const { orgId, token } = await setup();
    const made = await request(app).post('/api/v1/customers').set(token).send({ fullName: 'Sam', email: `sam${uniq()}@dead${uniq()}.test` }).expect(201);
    const id = made.body.data._id;
    await checkWaitingContacts({ data: { organizationId: orgId } });
    const get = async (q: string) => (await request(app).get(`/api/v1/customers?${q}`).set(token).expect(200)).body.data.map((c: { _id: string }) => c._id);
    expect(await get('emailStatus=bad')).toEqual([id]);
    await request(app).patch(`/api/v1/customers/${id}`).set(token).send({ email: `sam${uniq()}@good${uniq()}.test` }).expect(200);
    expect(await get('emailStatus=unchecked')).toEqual([id]);
    await checkWaitingContacts({ data: { organizationId: orgId } });
    expect(await get('emailStatus=ok')).toEqual([id]);
  });

  it('forgets a bounce when a person takes the address off the list', async () => {
    const { orgId, token, contact, check } = await setup();
    const c = await contact(`good${uniq()}.test`);
    await suppress(orgId, 'email', c.email!, 'hard_bounce');
    expect((await check(c))!.status).toBe('bad');
    const list = await request(app).get('/api/v1/suppressions').set(token);
    await request(app).delete(`/api/v1/suppressions/${list.body.data[0]._id}`).set(token).expect(200);
    expect((await CustomerModel.findById(c._id).lean())!.emailCheck).toBeUndefined();
    expect((await check(c))!.status).toBe('ok');
  });
});

describe('sending', () => {
  it('skips addresses that do not work, checking unknown ones first', async () => {
    const { contact, queue, message } = await setup();
    const dead = await contact(`dead${uniq()}.test`);
    expect(await message((await queue(dead))._id)).toMatchObject({ status: 'blocked', error: { code: 'BAD_EMAIL' } });
    const risky = await contact(`web${uniq()}.test`);
    expect((await queue(risky)).status).toBe('queued');
    expect(await message((await queue(risky, { skipRisky: true }))._id)).toMatchObject({ status: 'blocked', error: { code: 'RISKY_EMAIL' } });
    const slow = await contact(`slow${uniq()}.test`);
    expect((await queue(slow)).status).toBe('queued'); // not knowing is no reason to skip
    expect(sent).toHaveLength(0);
  });

  it('stops an email already in the line when the address turns out bad', async () => {
    const { contact, queue, deliver, message } = await setup();
    const c = await contact(`good${uniq()}.test`);
    const m = await queue(c);
    await CustomerModel.updateOne({ _id: c._id }, { 'emailCheck.status': 'bad' });
    await deliver(m._id);
    expect(sent).toHaveLength(0);
    expect((await message(m._id)).error!.code).toBe('BAD_EMAIL');
  });

  it('remembers a person the mail server refused at once', async () => {
    const { token, contact, queue, deliver, message } = await setup();
    const c = await contact(`good${uniq()}.test`);
    const m = await queue(c);
    answer = { status: 422, body: { message: '550 5.1.1 user unknown' } };
    await deliver(m._id).catch(() => undefined);
    expect((await message(m._id)).error!.code).toBe('BOUNCED');
    expect((await CustomerModel.findById(c._id).lean())!.emailCheck!.status).toBe('bad');
    answer = null;
    expect((await queue(c, { source: 'agent', purpose: 'service' })).status).toBe('blocked');
    // The lists behind the numbers hold exactly those emails.
    const listed = async (status: string) => (await request(app).get(`/api/v1/messaging/history?channel=email&direction=outbound&days=30&status=${status}`).set(token).expect(200)).body.meta.total;
    expect([await listed('returned'), await listed('not_sent'), await listed('arrived'), await listed('blocked')]).toEqual([1, 0, 0, 1]);
  });

  it('recognises a returned email by our own id, whatever provider sent it', async () => {
    const { orgId, contact, queue, message } = await setup();
    const c = await contact(`good${uniq()}.test`);
    const m = await queue(c);
    await MessageModel.updateOne({ _id: m._id }, { status: 'sent', providerMessageId: `gmail:${m._id}` });
    const raw = ['From: mailer-daemon@googlemail.com', 'To: hello@shop.test', 'Subject: Delivery Status Notification (Failure)', 'Message-ID: <r1@google.com>', '', 'The address was not found: 550 5.1.1 No such user', '', `X-ABA-Message-Id: ${m._id}`].join('\r\n');
    const b = parseBounce(raw, await simpleParser(raw))!;
    expect(await applyBounce(orgId, b)).toEqual({ matched: true });
    expect((await message(m._id)).status).toBe('failed');
    expect((await CustomerModel.findById(c._id).lean())!.emailCheck!.status).toBe('bad');
    // Another business cannot touch it.
    expect(await applyBounce(String((await setup()).orgId), b)).toEqual({ matched: false });
  });

  it('counts who is left out, on the Send page and in the results', async () => {
    const { token, contact, check, queue, orgId } = await setup();
    const [good, dead, web] = [await contact(`good${uniq()}.test`), await contact(`dead${uniq()}.test`), await contact(`web${uniq()}.test`)];
    for (const c of [good, dead, web]) await check(c);
    const est = async (skipRisky?: boolean) => (await request(app).post('/api/v1/campaigns/estimate').set(token).send({ channel: 'email', audience: { type: 'all', skipRisky } }).expect(200)).body.data;
    expect(await est()).toMatchObject({ reachable: 2, optedIn: 2, badEmail: 1, riskyEmail: 1 });
    expect(await est(true)).toMatchObject({ reachable: 1, optedIn: 1 });
    const p = await request(app).post('/api/v1/campaigns/audience-preview').set(token).send({ channel: 'email', audience: { type: 'all' }, show: 'skipped' }).expect(200);
    expect(p.body.data).toHaveLength(1);
    expect(p.body.data[0].reason).toContain('does not work');
    await queue(dead); await queue(good);
    await IntegrationModel.create({ organizationId: orgId, provider: 'smtp', accountKey: 'me@own.test', status: 'connected', credentials: encryptJson({}), config: { fromEmail: 'me@own.test' } });
    const hl = (await request(app).get('/api/v1/email/health').set(token).expect(200)).body.data;
    expect(hl.contacts).toEqual({ verified: 0, ok: 1, risky: 1, bad: 1, unchecked: 0, waiting: 0 });
    expect(hl.delivery).toMatchObject({ skipped: 1, skippedBad: 1, waiting: 1 });
    expect(hl.senders).toContainEqual({ address: 'me@own.test', provider: 'smtp', seesReturns: false, fix: 'mailbox' });
  });
});

describe('open tracking', () => {
  it('is off until switched on, then shows that a bulk email arrived', async () => {
    const { token, contact, queue, deliver, message } = await setup();
    Object.assign(env, { API_PUBLIC_URL: 'https://api.shop.test' });
    const c = await contact(`good${uniq()}.test`);
    await deliver((await queue(c))._id);
    expect(sent.at(-1)!.html).not.toContain('email-open');
    await request(app).put('/api/v1/email/health/open-tracking').set(token).send({ on: true }).expect(200);
    await deliver((await queue(c, { source: 'agent', purpose: 'service' }))._id);
    expect(sent.at(-1)!.html).not.toContain('email-open'); // personal emails never
    const m = await queue(c);
    await deliver(m._id);
    const path = /src="https:\/\/api\.shop\.test([^"]+email-open[^"]+)"/.exec(sent.at(-1)!.html)![1]!;
    await request(app).get(path.replace(/\.[^.]+\.gif$/, '.wrongsignature.gif')).expect(200);
    expect((await message(m._id)).status).toBe('sent');
    const r = await request(app).get(path).expect(200);
    expect(r.headers['content-type']).toBe('image/gif');
    expect((await message(m._id)).status).toBe('read');
    expect((await CustomerModel.findById(c._id).lean())!.emailCheck!.status).toBe('verified');
  });
});

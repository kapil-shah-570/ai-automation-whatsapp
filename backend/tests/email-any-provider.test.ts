import net from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, uniq } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { dnsResolver, checkSenderDomain, dailyCapFor } from '../src/modules/email/sending/deliverability';
import { mailProbe } from '../src/modules/email/providers/shared/mail-detect';
import { IMAP_PRESETS, SMTP_PRESETS } from '../src/modules/email/providers/shared/mail-hosts';
import { explainMailError } from '../src/modules/email/providers/shared/mail-errors';
import { classifySmtpError, closeSmtpPools } from '../src/modules/email/providers/smtp';
import { sendRateFor } from '../src/modules/email/sending/send-rate';
import { microsoftSend } from '../src/modules/email/providers/microsoft';
import { MessageModel } from '../src/modules/conversations/message.model';
import { IntegrationModel } from '../src/modules/integrations/integration.model';

/** A small real SMTP server: accepts one login and keeps what it receives. */
const inbox: { to: string; data: string }[] = [];
const server = net.createServer((sock) => {
  let buf = ''; let data = false; let to = ''; let mail = '';
  const say = (s: string) => sock.write(`${s}\r\n`);
  say('220 mail.shop.test ESMTP Exim');
  sock.on('error', () => undefined);
  sock.on('data', (d) => {
    buf += d.toString();
    for (let i; (i = buf.indexOf('\r\n')) >= 0;) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (data) { if (line === '.') { data = false; inbox.push({ to, data: mail }); mail = ''; say('250 OK id=1'); } else mail += `${line}\n`; continue; }
      if (/^EHLO/i.test(line)) sock.write('250-mail.shop.test\r\n250 AUTH PLAIN\r\n');
      else if (/^AUTH PLAIN /i.test(line)) say(Buffer.from(line.slice(11), 'base64').toString().endsWith('\0right-password') ? '235 OK' : '535 Incorrect authentication data');
      else if (/^RCPT/i.test(line)) { to = /<(.+?)>/.exec(line)![1]!; say('250 OK'); }
      else if (/^DATA/i.test(line)) { data = true; say('354 go'); }
      else if (/^QUIT/i.test(line)) { say('221 bye'); sock.end(); }
      else say('250 OK');
    }
  });
});
let port = 0;
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as net.AddressInfo).port;
  await registerAllJobs();
  startWorkers(['email', 'campaigns']);
});
afterAll(async () => { await stopWorkers(); closeSmtpPools(); server.close(); });
afterEach(() => vi.restoreAllMocks());

describe('finding mail settings from an address', () => {
  const detect = async (email: string, token: string) => (await request(app).post('/api/v1/integrations/email/detect').set(auth(token)).send({ email }).expect(200)).body.data;

  it('knows the common services by address or by where the domain receives mail', async () => {
    const { token } = await registerOrg();
    const mx: Record<string, string[]> = { 'g.test': ['aspmx.l.google.com'], 'z.test': ['mx.zoho.in'], 'h.test': ['mx1.hostinger.com'], 'm.test': ['m-test.mail.protection.outlook.com'] };
    vi.spyOn(dnsResolver, 'mx').mockImplementation(async (d) => mx[d] ?? []);
    const greet = vi.spyOn(mailProbe, 'greet');
    for (const [email, preset] of [['a@gmail.com', 'gmail'], ['a@yahoo.com', 'yahoo'], ['a@icloud.com', 'icloud'], ['a@g.test', 'gmail'], ['a@z.test', 'zoho_in'], ['a@h.test', 'hostinger']]) {
      const r = await detect(email!, token);
      expect(r.smtp.preset, email).toBe(preset);
      expect(r.inbox.preset, email).toBe(preset);
    }
    expect(await detect('a@m.test', token)).toMatchObject({ smtp: { preset: 'outlook' }, warning: true });
    expect(await detect('a@hotmail.com', token)).toMatchObject({ found: false, warning: true });
    expect(greet).not.toHaveBeenCalled();
  });

  it('finds a cPanel server, using the name its certificate is made for', async () => {
    const { token } = await registerOrg();
    vi.spyOn(dnsResolver, 'mx').mockResolvedValue(['shop.test']);
    const spy = vi.spyOn(mailProbe, 'greet').mockImplementation(async (h, p) => (h === 'mail.shop.test' ? { ok: p !== 587 } : { ok: false }));
    expect(await detect('info@shop.test', token)).toMatchObject({ found: true, smtp: { preset: 'cpanel', config: { host: 'mail.shop.test' } }, inbox: { preset: 'cpanel', config: { imapHost: 'mail.shop.test', smtpHost: 'mail.shop.test' } } });
    spy.mockImplementation(async (h, p) => (h === 'server12.host.test' ? { ok: true } : p === 587 ? { ok: false } : { ok: false, certNames: ['*.host.test', 'server12.host.test'] }));
    expect((await detect('info@shop.test', token)).smtp).toEqual({ preset: 'cpanel', config: { host: 'server12.host.test' } });
    spy.mockResolvedValue({ ok: false });
    expect((await detect('info@shop.test', token)).found).toBe(false);
  });

  it('is only for people who may manage connections', async () => {
    await request(app).post('/api/v1/integrations/email/detect').send({ email: 'a@gmail.com' }).expect(401);
  });
});

describe('sending from any mailbox', () => {
  it('connects a mailbox by server name and sends a bulk campaign through it', async () => {
    const { token } = await registerOrg();
    const from = `info${uniq()}@shop.test`;
    const connect = (password: string) => request(app).put('/api/v1/integrations/smtp').set(auth(token)).send({ credentials: { password }, config: { fromEmail: from, fromName: 'Shop', host: '127.0.0.1', port, secure: false, hourlyLimit: 36000, sendRatePerSecond: 50 } }).expect(200);
    const wrong = (await connect('wrong')).body.data.test;
    expect(wrong.ok).toBe(false);
    expect(wrong.message).toMatch(/Login refused/);
    expect((await connect('right-password')).body.data.test.ok).toBe(true);

    const people = Array.from({ length: 5 }, (_, i) => `p${i}-${uniq()}@customer.test`);
    for (const email of people) await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: `Person ${email}`, email, consent: { email: { status: 'opted_in' } } }).expect(201);
    await request(app).patch('/api/v1/organization/settings').set(auth(token)).send({ approvals: { bulkEmail: false } });
    const c = (await request(app).post('/api/v1/campaigns').set(auth(token)).send({ name: 'Offer', channel: 'email', purpose: 'marketing', audience: { type: 'all' }, content: { email: { subject: 'Offer for you', html: '<p>Hello</p>', provider: 'smtp', accountKey: from } }, throttlePerMinute: 1000, respectQuietHours: false }).expect(201)).body.data;
    const launch = (await request(app).post(`/api/v1/campaigns/${c._id}/launch`).set(auth(token)).send({}).expect(200)).body.data;
    if (launch.approvalRequired) {
      const a = (await request(app).get('/api/v1/approvals?type=campaign').set(auth(token))).body.data[0];
      await request(app).post(`/api/v1/approvals/${a._id}/decision`).set(auth(token)).send({ status: 'approved' }).expect(200);
    }
    await vi.waitFor(async () => expect(await MessageModel.countDocuments({ campaignId: c._id, status: 'sent' })).toBe(5), { timeout: 15_000, interval: 200 });
    const got = inbox.filter((m) => people.includes(m.to));
    expect(got.map((m) => m.to).sort()).toEqual([...people].sort());
    expect(got[0]!.data).toMatch(new RegExp(`From: "?Shop"? <${from}>`));
    expect(got[0]!.data).toMatch(/List-Unsubscribe:\s+</);
  });

  it('removes a limit when its field is emptied', async () => {
    const { token } = await registerOrg();
    const from = `info${uniq()}@shop.test`;
    const put = (config: object) => request(app).put('/api/v1/integrations/smtp').set(auth(token)).send({ accountKey: from, credentials: { password: 'right-password' }, config }).expect(200);
    await put({ fromEmail: from, host: '127.0.0.1', port, secure: false, hourlyLimit: 200 });
    await put({ hourlyLimit: null });
    const cfg = (await IntegrationModel.findOne({ provider: 'smtp', accountKey: from }).lean())!.config as Record<string, unknown>;
    expect(cfg).toMatchObject({ host: '127.0.0.1' });
    expect(cfg.hourlyLimit).toBeUndefined();
  });

  it('keeps to the hourly limit of web hosts, and waits instead of failing when it is reached', () => {
    expect(sendRateFor('smtp', { fromEmail: 'a@shop.test', hourlyLimit: 180 })).toBe(0.05);
    expect(sendRateFor('smtp', { fromEmail: 'a@shop.test', hourlyLimit: 100_000 })).toBe(1);
    expect(dailyCapFor('smtp', { fromEmail: 'a@shop.test', hourlyLimit: 200 }).cap).toBe(4800);
    expect(classifySmtpError({ responseCode: 550, message: '550 Domain shop.test has exceeded the max emails per hour (201/200 (100%)) allowed. Message discarded.' })).toMatchObject({ rateLimited: true, retryable: true, quotaExceeded: false });
    // One full mailbox at the receiver must not stop the whole campaign until tomorrow.
    expect(classifySmtpError({ responseCode: 552, message: '552 5.2.2 Mailbox quota exceeded for this recipient' })).toMatchObject({ rateLimited: false, quotaExceeded: false, retryable: false });
  });

  it('says what to change when a server refuses', () => {
    expect(explainMailError({ code: 'ESOCKET', message: "Hostname/IP does not match certificate's altnames: Host: mail.shop.test. is not in the cert's altnames: DNS:server12.host.test, DNS:www.host.test" }, 'mail.shop.test')).toMatch(/made for server12\.host\.test, www\.host\.test/);
    expect(explainMailError({ code: 'ETIMEDOUT', message: 'Connection timeout' }, 'mail.shop.test', 465)).toMatch(/on port 465/);
  });

  it('has complete settings for every listed provider', async () => {
    expect(new Set(SMTP_PRESETS.map((p) => p.key)).size).toBe(SMTP_PRESETS.length);
    for (const p of SMTP_PRESETS) for (const k of ['host', 'port']) expect(k in p.values || p.ask?.includes(k), `${p.key}.${k}`).toBe(true);
    for (const p of IMAP_PRESETS) for (const k of ['imapHost', 'imapPort', 'smtpHost', 'smtpPort']) expect(k in p.values || p.ask?.includes(k), `${p.key}.${k}`).toBe(true);
    // A yahoo.com address through Yahoo's own server is genuine; through another service it is not.
    expect((await checkSenderDomain('a@yahoo.com', 'smtp', { host: 'smtp.mail.yahoo.com' })).overall).toBe('warn');
    expect((await checkSenderDomain('a@yahoo.com', 'smtp', { host: 'smtp-relay.brevo.com' })).overall).toBe('fail');
  });
});

describe('Microsoft 365', () => {
  const creds = () => ({ tenantId: `tenant-${uniq()}`, clientId: 'client-id-123456', clientSecret: 'client-secret-123456' });
  const json = (status: number, body: unknown, headers = {}) => new Response(status === 202 ? null : JSON.stringify(body), { status, headers });
  const tokenWith = (roles: string[]) => `h.${Buffer.from(JSON.stringify({ roles })).toString('base64url')}.s`;

  it('connects only when the app may send', async () => {
    const { token } = await registerOrg();
    let roles: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(200, { access_token: tokenWith(roles), expires_in: 3600 }));
    const put = () => request(app).put('/api/v1/integrations/microsoft').set(auth(token)).send({ credentials: creds(), config: { fromEmail: `a${uniq()}@work.test` } }).expect(200);
    expect((await put()).body.data.test).toMatchObject({ ok: false, message: expect.stringMatching(/Mail\.Send/) });
    roles = ['Mail.Send'];
    expect((await put()).body.data.test.ok).toBe(true);
    expect((await request(app).get('/api/v1/email/accounts').set(auth(token))).body.data.map((a: { provider: string }) => a.provider)).toContain('microsoft');
  });

  it('sends the whole email with its headers, and waits when Microsoft says slow down', async () => {
    const sent: { url: string; body: string }[] = [];
    let busy = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).startsWith('https://login.microsoftonline.com/')) return json(200, { access_token: tokenWith(['Mail.Send']), expires_in: 3600 });
      if (busy) return json(429, { error: { code: 'ApplicationThrottled', message: 'Too many requests' } }, { 'retry-after': '20' });
      sent.push({ url: String(url), body: Buffer.from(String(init!.body), 'base64').toString() });
      return json(202, null);
    });
    const c = creds();
    const mail = { from: 'a@work.test', to: 'b@x.test', subject: 'Hi', html: '<p>Hello</p>', headers: { 'List-Unsubscribe': '<https://x.test/u>' } };
    await microsoftSend(c, { fromEmail: 'a@work.test' }, mail);
    expect(sent[0]!.url).toBe('https://graph.microsoft.com/v1.0/users/a%40work.test/sendMail');
    expect(sent[0]!.body).toMatch(/List-Unsubscribe: <https:\/\/x\.test\/u>/);
    busy = true;
    await expect(microsoftSend(c, { fromEmail: 'a@work.test' }, mail)).rejects.toMatchObject({ retryable: true, limit: { rateLimited: true, retryAfterMs: 20_000 } });
  });
});

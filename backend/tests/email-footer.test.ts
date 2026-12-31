import type { Job } from 'bullmq';
import { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, auth, registerOrg, uniq } from './helpers';
import { composeEmail } from '../src/modules/messaging/compose.service';
import { MessageModel } from '../src/modules/conversations/message.model';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { IntegrationModel } from '../src/modules/integrations/integration.model';
import { deliverEmail, queueEmail } from '../src/modules/email/sending/email.service';
import { OrganizationModel } from '../src/modules/organizations/organization.model';
import { encryptJson } from '../src/common/utils/crypto';

const realFetch = globalThis.fetch;
let sent: { html: string; text: string }[] = [];
beforeAll(() => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    if (!String(input).startsWith('https://api.resend.com')) return realFetch(input, init);
    sent.push(JSON.parse(String(init!.body)));
    return new Response(JSON.stringify({ id: uniq() }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});
afterAll(() => { vi.restoreAllMocks(); });
beforeEach(() => { sent = []; });

const count = (s: string, what: string) => s.split(what).length - 1;
const footer = { style: 'simple', name: 'Acme <Travels>', phone: '+977 1 555', websites: ['acme.test', '', 'shop.acme.test'], address: 'Lane 1\nPokhara', social: { facebook: 'facebook.com/acme' } };

const setup = async () => {
  const org = await registerOrg();
  const orgId = String(org.user.organizationId);
  await IntegrationModel.create({ organizationId: orgId, provider: 'resend', accountKey: 'hello@shop.test', status: 'connected', credentials: encryptJson({ apiKey: 're_x' }), config: { fromEmail: 'hello@shop.test' } });
  const c = await CustomerModel.create({ organizationId: orgId, fullName: 'Ria', email: `ria${uniq()}@x.test`, consent: { email: { status: 'opted_in' } } });
  const token = auth(org.token);
  const save = (body: Record<string, unknown>) => request(app).put('/api/v1/email/footer').set(token).send(body);
  /** Sends one email through the real pipeline and returns what the provider got. */
  const send = async (over: Partial<Parameters<typeof queueEmail>[0]> = {}) => {
    const r = await queueEmail({ organizationId: orgId, customerId: String(c._id), subject: 'Hello', html: '<p>Written words</p>', text: 'Written words', source: 'agent', purpose: 'service', throwIfBlocked: true, ...over });
    await deliverEmail({ data: { organizationId: orgId, messageId: String(r.message!._id) }, attemptsMade: 0, opts: { attempts: 1 }, updateData: async () => undefined } as unknown as Job<never>);
    return { mail: sent.at(-1)!, saved: (await MessageModel.findById(r.message!._id).lean())! };
  };
  return { orgId, token, save, send };
};

describe('email footer', () => {
  it('changes nothing until a footer is saved, or when it is off', async () => {
    const { token, save, send } = await setup();
    const get = await request(app).get('/api/v1/email/footer').set(token).expect(200);
    expect(get.body.data).toMatchObject({ saved: false, footer: { enabled: false } });
    expect((await send()).mail).toMatchObject({ html: '<p>Written words</p>', text: 'Written words' });
    await save({ ...footer, enabled: false }).expect(200);
    expect((await send()).mail.html).toBe('<p>Written words</p>');
    expect((await send({ purpose: 'marketing' })).mail.html).toContain('You received this because you subscribed');
  });

  it('is on every email that is sent, but not in the saved message', async () => {
    const { save, send } = await setup();
    await save(footer).expect(200);
    const { mail, saved } = await send();
    expect(mail.html).toContain('Acme &lt;Travels&gt;');
    expect(mail.html).toContain('href="https://acme.test"');
    expect(mail.html).toContain('Lane 1<br>Pokhara');
    expect(mail.html).not.toContain('Unsubscribe');
    expect(mail.text).toMatch(/^Written words\n\n-+\nAcme <Travels>/);
    expect(mail.text).toContain('Facebook: https://facebook.com/acme');
    expect(saved.body).toBe('<p>Written words</p>');
  });

  it('marketing emails have exactly one unsubscribe link, in every design', async () => {
    const { orgId, save, send } = await setup();
    await save({ ...footer, style: 'branded', color: '#ffee00' }).expect(200);
    const branded = await composeEmail(orgId, { source: 'Hi there', design: 'branded', banner: { title: 'Sale' } }, { marketing: true });
    for (const html of ['<p>Hi</p>', branded.html, '<p>Hi <a href="{{unsubscribeUrl}}">Stop</a></p>', '<html><body><p>Hi</p></body></html>']) {
      const { mail } = await send({ purpose: 'marketing', html, text: undefined });
      expect(count(mail.html, '/public/unsubscribe?token=')).toBe(1);
      expect(count(mail.html, 'Acme &lt;Travels&gt;')).toBe(1);
      expect(mail.text).toContain('Unsubscribe: http');
      expect(mail.html).toContain('background:#ffee00');
      expect(mail.html).toContain('color:#1a1a1a'); // readable on a light colour
      if (html.endsWith('</html>')) expect(mail.html.endsWith('</body></html>')).toBe(true);
    }
    // The built-in footer of the branded design was replaced, not doubled.
    const { mail } = await send({ purpose: 'marketing', html: branded.html });
    expect(mail.html).not.toContain('border-top:1px solid #eeeeee');
    expect(count(mail.html, '</table>')).toBe(count(mail.html, '<table'));
  });

  it('can be left off replies', async () => {
    const { save, send } = await setup();
    const headers = { 'In-Reply-To': '<a@b>' };
    await save(footer).expect(200);
    expect((await send({ headers })).mail.html).toContain('Acme');
    await save({ ...footer, onReplies: false }).expect(200);
    expect((await send({ headers })).mail.html).not.toContain('Acme');
    expect((await send()).mail.html).toContain('Acme');
  });

  it('previews a draft while typing, and refuses to save bad links', async () => {
    const { token, save } = await setup();
    const p = await request(app).post('/api/v1/email/footer/preview').set(token).send({ html: '<p>x</p>', purpose: 'marketing', footer: { ...footer, websites: ['javascript:alert(1)'], email: 'half' } }).expect(200);
    expect(p.body.data).toMatchObject({ hasFooter: true });
    expect(p.body.data.html).toContain('{{unsubscribeUrl}}');
    expect(p.body.data.html).not.toContain('javascript:');
    await save({ ...footer, websites: ['not a link'] }).expect(400);
    await save({ ...footer, email: 'half' }).expect(400);
  });

  it('puts each website on its own line, also for a footer saved with the old single website', async () => {
    const { orgId, token, save, send } = await setup();
    await save(footer).expect(200);
    const { mail } = await send();
    expect(mail.html).toMatch(/<div[^>]*><a href="https:\/\/acme\.test"[^>]*>acme\.test<\/a><\/div>\n<div[^>]*><a href="https:\/\/shop\.acme\.test"/);
    expect(mail.text).toContain('https://acme.test\nhttps://shop.acme.test');
    await OrganizationModel.collection.updateOne({ _id: new Types.ObjectId(orgId) }, { $set: { 'settings.emailFooter.website': 'https://old.test' }, $unset: { 'settings.emailFooter.websites': 1 } });
    expect((await request(app).get('/api/v1/email/footer').set(token)).body.data.footer.websites).toEqual(['https://old.test']);
    expect((await send()).mail.html).toContain('href="https://old.test"');
  });

  it('shows an uploaded logo on the opposite side of the text', async () => {
    const { token, save, send } = await setup();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    png.writeUInt32BE(280, 16); png.writeUInt32BE(100, 20); // only the header is read
    const up = (b: Buffer) => request(app).post('/api/v1/email/footer/logo').set(token).send({ png: b.toString('base64') });
    await up(Buffer.from('<svg onload=alert(1)></svg>'.repeat(3))).expect(400);
    const { logo } = (await up(png).expect(200)).body.data;
    expect((await up(png).expect(200)).body.data.logo).toBe(logo);
    const order = async (align: string) => { await save({ ...footer, showLogo: true, logo, align }).expect(200); const h = (await send()).mail.html; return { h, logoFirst: h.indexOf('<img') < h.indexOf('Acme &lt;') }; };
    const left = await order('left');
    expect(left.logoFirst).toBe(false);
    expect(left.h).toContain('width="140" height="50"');
    expect(left.h).toMatch(/text-align:right;padding-left:16px">\n<img/);
    const right = await order('right');
    expect(right.logoFirst).toBe(true);
    expect(right.h).toMatch(/text-align:left;padding-right:16px">\n<img/);
    expect((await order('center')).logoFirst).toBe(true);
    // Anyone's mail program can load it, without signing in.
    const src = /<img src="([^"]+)"/.exec(right.h)![1]!;
    const img = await request(app).get(new URL(src).pathname).expect(200);
    expect(img.headers).toMatchObject({ 'content-type': 'image/png', 'cross-origin-resource-policy': 'cross-origin' });
    expect(Buffer.compare(img.body, png)).toBe(0);
    await request(app).get(new URL(src).pathname.replace(/[^/]+$/, 'x.png')).expect(404);
  });

  it('belongs to one business only', async () => {
    const a = await setup(); const b = await setup();
    await a.save(footer).expect(200);
    expect((await b.send()).mail.html).not.toContain('Acme');
  });
});

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, uniq } from './helpers';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { MessageModel } from '../src/modules/conversations/message.model';
import { CampaignModel } from '../src/modules/campaigns/campaign.model';
import { registerAllJobs } from '../src/jobs';
import { htmlToSource, toWhatsAppMessage } from '../src/common/utils/rich-text';

const realFetch = globalThis.fetch;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
let spy: ReturnType<typeof vi.spyOn>;
// Doubles for Meta's Graph API and Resend: tests never call real providers.
beforeAll(async () => {
  await registerAllJobs();
  spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('https://graph.facebook.com')) return /fields=display_phone_number/.test(url) ? json({ id: '1', display_phone_number: '+1 555', verified_name: 'Biz' }) : json({ success: true, data: [], messages: [{ id: `wamid.${Date.now()}` }] });
    if (url.startsWith('https://api.resend.com')) return url.endsWith('/domains') ? json({ data: [{ id: 'd1', name: 'lakehotel.test', status: 'verified' }] }) : json({ id: crypto.randomUUID() });
    return realFetch(input, init);
  });
});
afterAll(() => spy.mockRestore());

const brand = async (token: string) => request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { brand: { website: 'lakehotel.test', logoUrl: 'https://lakehotel.test/logo.png', color: '#0f766e' } } }).expect(200);
const phone = () => `+97798${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

const EMAIL = `Hi {{customer.firstName|there}},

## Spring offer
**20% off** every room until *31 March*.

- Free breakfast
- Lake view

> Loved by 2,000 guests

![Lake view](https://lakehotel.test/lake.jpg)

[button: Book now](https://lakehotel.test/book)

Best regards,
Lake Hotel team`;

describe('message editor: what you write is what is sent', () => {
  it('previews a branded email and gives the business sign-off', async () => {
    const { token } = await registerOrg();
    await brand(token);
    const info = await request(app).get('/api/v1/messaging/compose-info').set(auth(token)).expect(200);
    expect(info.body.data).toMatchObject({ color: '#0f766e', hasLogo: true });
    expect(info.body.data.signature).toMatch(/Best regards/);

    const r = await request(app).post('/api/v1/messaging/format').set(auth(token)).send({ channel: 'email', text: EMAIL, design: 'branded', banner: { title: 'Spring sale' }, preheader: 'Book before 31 March', purpose: 'marketing' }).expect(200);
    const { html, text } = r.body.data;
    expect(html).toContain('Book before 31 March');
    expect(html).toContain('https://lakehotel.test/logo.png');
    expect(html).toContain('Spring sale');
    expect(html).toMatch(/<h2[^>]*>Spring offer<\/h2>/);
    expect(html).toContain('<strong>20% off</strong>');
    expect(html).toContain('<strong>31 March</strong>');
    expect(html).toContain('<blockquote');
    expect(html).toContain('<img src="https://lakehotel.test/lake.jpg"');
    expect(html).toMatch(/href="https:\/\/lakehotel.test\/book"[^>]*>Book now</);
    expect(html).toContain('{{unsubscribeUrl}}');
    expect(html).toContain('#0f766e');
    expect(text).toContain('Book now: https://lakehotel.test/book');
    expect(text).not.toContain('**');

    // A plain letter has no banner or logo.
    const letter = await request(app).post('/api/v1/messaging/format').set(auth(token)).send({ channel: 'email', text: EMAIL, design: 'letter' }).expect(200);
    expect(letter.body.data.html).not.toContain('logo.png');
  });

  it('turns WhatsApp text into the right WhatsApp message', () => {
    const plain = toWhatsAppMessage('## Hello\n**Big** news ~~old~~\n- one\n---\nSee https://x.test');
    expect(plain.message).toEqual({ type: 'text', text: '*Hello*\n*Big* news ~old~\n• one\n━━━━━━━━━━\nSee https://x.test', previewUrl: true });
    const button = toWhatsAppMessage('![](https://x.test/a.jpg)\n\n*Sale* today\n\n[button: Shop now](https://x.test/shop)');
    expect(button.message).toMatchObject({ type: 'interactive', interactive: { type: 'cta_url', header: { type: 'image', image: { link: 'https://x.test/a.jpg' } }, body: { text: '*Sale* today' }, action: { parameters: { display_text: 'Shop now', url: 'https://x.test/shop' } } } });
    const image = toWhatsAppMessage('![Menu](https://x.test/menu.jpg)\n\nOur new menu ![b](https://x.test/b.jpg)');
    expect(image.message).toEqual({ type: 'image', media: { link: 'https://x.test/menu.jpg', caption: 'Our new menu' } });
    expect(image.notes[0]).toMatch(/one picture/);
    const two = toWhatsAppMessage('[button: A](https://x.test/a) [button: B](https://x.test/b)');
    expect(two.message.type).toBe('text');
    expect(two.notes[0]).toMatch(/one link button/);
  });

  it('sends a formatted WhatsApp message with a real button, personalised', async () => {
    const { token } = await registerOrg();
    await request(app).put('/api/v1/integrations/whatsapp').set(auth(token)).send({ credentials: { accessToken: 'EAAG-test-token-abcdefghijk', appSecret: 'secret-compose' }, config: { phoneNumberId: String(Math.floor(Math.random() * 1e12)), wabaId: '9' } }).expect(200);
    const cust = (await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Asha Rai', phone: phone() }).expect(201)).body.data;
    await CustomerModel.updateOne({ _id: cust._id }, { lastInboundAt: new Date() });
    const r = await request(app).post('/api/v1/whatsapp/send').set(auth(token)).send({ customerId: cust._id, message: { type: 'text', format: 'rich', text: 'Hi **{{customer.firstName|there}}**,\n\nYour table is ready.\n\n[button: See menu](https://lakehotel.test/menu)' } }).expect(201);
    const msg = await MessageModel.findById(r.body.data._id).lean();
    expect(msg!.type).toBe('interactive');
    expect(msg!.interactive).toMatchObject({ type: 'cta_url', body: { text: 'Hi *Asha*,\n\nYour table is ready.' }, action: { parameters: { display_text: 'See menu' } } });

    // Without a button: formatted text with links that can be tapped.
    const t = await request(app).post('/api/v1/whatsapp/send').set(auth(token)).send({ customerId: cust._id, message: { type: 'text', format: 'rich', text: '### Hours\n- **Mon–Fri** 9–5\n[Map](https://lakehotel.test/map)' } }).expect(201);
    expect((await MessageModel.findById(t.body.data._id).lean())!.body).toBe('*Hours*\n• *Mon–Fri* 9–5\nMap: https://lakehotel.test/map');
  });

  it('makes campaign emails from the editor text and keeps the text for editing', async () => {
    const { token } = await registerOrg();
    await brand(token);
    await request(app).put('/api/v1/integrations/resend').set(auth(token)).send({ credentials: { apiKey: 're_test_123456789' }, config: { fromEmail: `hi${uniq()}@lakehotel.test` } }).expect(200);
    await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Asha Rai', email: `asha${uniq()}@example.com` }).expect(201);
    const c = await request(app).post('/api/v1/campaigns').set(auth(token)).send({ name: 'Spring', channel: 'email', audience: { type: 'all' }, purpose: 'marketing', content: { email: { subject: 'Spring', source: EMAIL, design: 'branded', banner: { title: 'Spring sale' } } } }).expect(201);
    const saved = await CampaignModel.findById(c.body.data._id).lean();
    expect(saved!.content!.email!.source).toBe(EMAIL);
    expect(saved!.content!.email!.html).toContain('<strong>20% off</strong>');
    expect(saved!.content!.email!.text).toContain('Book now: https://lakehotel.test/book');
    // Edit the text: the HTML follows.
    await request(app).patch(`/api/v1/campaigns/${c.body.data._id}`).set(auth(token)).send({ content: { email: { subject: 'Spring', source: 'Now **30% off**', design: 'letter' } } }).expect(200);
    const edited = await CampaignModel.findById(c.body.data._id).lean();
    expect(edited!.content!.email!.html).toContain('<strong>30% off</strong>');
    expect(edited!.content!.email!.html).not.toContain('Spring sale');

    // Test email from the editor text.
    const test = await request(app).post('/api/v1/messaging/test').set(auth(token)).send({ channel: 'email', to: `me${uniq()}@example.com`, email: { subject: 'Hi', source: 'Hello **there**', design: 'letter' } }).expect(200);
    const m = await MessageModel.findById(test.body.data.messageId).lean();
    expect(JSON.stringify(m)).toContain('<strong>there</strong>');
  });

  it('saves editor templates, copies them, and restyles old HTML templates without changing them', async () => {
    const { token } = await registerOrg();
    await brand(token);
    const t = await request(app).post('/api/v1/email/templates').set(auth(token)).send({ name: 'Spring', subject: 'Spring offer', source: EMAIL, design: 'branded', banner: { title: 'Spring sale' }, category: 'marketing' }).expect(201);
    expect(t.body.data.html).toContain('Spring sale');
    expect(t.body.data.source).toBe(EMAIL);
    // Changing only the design re-makes the HTML from the saved text.
    const p = await request(app).patch(`/api/v1/email/templates/${t.body.data._id}`).set(auth(token)).send({ design: 'letter' }).expect(200);
    expect(p.body.data.html).not.toContain('Spring sale');
    expect(p.body.data.html).toContain('<strong>20% off</strong>');
    const copy = await request(app).post(`/api/v1/email/templates/${t.body.data._id}/duplicate`).set(auth(token)).send({}).expect(201);
    expect(copy.body.data).toMatchObject({ name: 'Spring (copy)', source: EMAIL, design: 'letter' });

    const oldHtml = '<table><tr><td><h1>Welcome!</h1><p>Hi {{customer.fullName|there}},<br>thanks for joining <b>Lake Hotel</b>.</p><ul><li>Free wifi</li><li>Late checkout</li></ul><a href="https://lakehotel.test/book" style="padding:12px;background:#000">Book now</a><p><a href="https://lakehotel.test">Our website</a> · <a href="{{unsubscribeUrl}}">Unsubscribe</a></p></td></tr></table>';
    const old = await request(app).post('/api/v1/email/templates').set(auth(token)).send({ name: 'Old welcome', subject: 'Welcome to {{customer.fullName}}', html: oldHtml, category: 'marketing' }).expect(201);
    const re = await request(app).post(`/api/v1/email/templates/${old.body.data._id}/duplicate`).set(auth(token)).send({ restyle: true }).expect(201);
    expect(re.body.data.name).toBe('Old welcome (new design)');
    expect(re.body.data.design).toBe('branded');
    expect(re.body.data.source).toContain('# Welcome!');
    expect(re.body.data.source).toContain('**Lake Hotel**');
    expect(re.body.data.source).toContain('- Free wifi\n- Late checkout');
    expect(re.body.data.source).toContain('[button: Book now](https://lakehotel.test/book)');
    expect(re.body.data.html).toContain('https://lakehotel.test/logo.png');
    const orig = await request(app).get(`/api/v1/email/templates/${old.body.data._id}`).set(auth(token)).expect(200);
    expect(orig.body.data.html).toBe(oldHtml);

    const starters = await request(app).get('/api/v1/email/templates/starters').set(auth(token)).expect(200);
    expect(starters.body.data[0]).toMatchObject({ design: 'branded' });
    expect(starters.body.data[0].source).toContain('[button:');
  });

  it('turns HTML into editor text (best effort)', () => {
    expect(htmlToSource('<p>A &amp; B<br>next</p><hr><img src="https://x.test/i.png" alt="pic"><ol><li>one</li><li>two</li></ol>')).toBe('A & B\nnext\n\n---\n\n![pic](https://x.test/i.png)\n\n1. one\n2. two');
  });

  it('uses the colours picked for one email, keeps them in the template, and goes back to the brand colour', async () => {
    const { token } = await registerOrg();
    await brand(token);
    const email = { source: 'Hi [here](https://a.test)\n\n[button: Go](https://a.test)', design: 'branded', banner: { title: 'Sale' } };
    const made = await request(app).post('/api/v1/email/templates').set(auth(token)).send({ ...email, name: 'Own colours', subject: 'S', colors: { main: '#c2185b', text: '#ffeeaa', background: '#101010' } }).expect(201);
    const t = made.body.data;
    expect(t.colors).toEqual({ main: '#c2185b', text: '#ffeeaa', background: '#101010' });
    expect(t.html).toContain('background:#c2185b;padding:0');
    expect(t.html).toContain('color:#ffeeaa;text-decoration:none');
    expect(t.html).toContain('<div style="background:#101010;padding:24px 12px">');
    expect(t.html).not.toContain('#0f766e');
    // Changing something else keeps them.
    const edited = await request(app).patch(`/api/v1/email/templates/${t._id}`).set(auth(token)).send({ banner: { title: 'New sale' } }).expect(200);
    expect(edited.body.data.html).toContain('background:#c2185b');
    const reset = await request(app).patch(`/api/v1/email/templates/${t._id}`).set(auth(token)).send({ colors: { main: '', text: '', background: '' } }).expect(200);
    expect(reset.body.data.html).toContain('background:#0f766e;padding:0');
    // A very light colour: dark words on it, and links that can still be read on white.
    const light = await request(app).post('/api/v1/messaging/format').set(auth(token)).send({ channel: 'email', text: email.source, design: 'branded', banner: email.banner, colors: { main: '#ffee00' } }).expect(200);
    expect(light.body.data.html).toContain('color:#1a1a1a;text-decoration:none');
    expect(light.body.data.html).toContain('style="color:#222222;text-decoration:underline"');
    await request(app).post('/api/v1/messaging/format').set(auth(token)).send({ channel: 'email', text: 'x', design: 'branded', colors: { main: 'red;x' } }).expect(400);
  });
});

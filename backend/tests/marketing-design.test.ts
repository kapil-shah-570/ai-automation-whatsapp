import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';

const realFetch = globalThis.fetch;
const prompts: string[] = [];
const emailBody = `Hi {{customer.fullName|there}},

Spring is here and so are our best prices.

## Why you'll love it
- **20% off** every room until **31 March**
- Free breakfast

---

[button: Book now](https://lakehotel.test/book)

Also see [our partner deals](https://invented-partner.test/deals).

Best regards,
Lake Hotel team`;

const mock = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (!url.startsWith('https://api.openai.com/v1')) return realFetch(input, init);
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  const body = JSON.parse(String(init!.body));
  const system = String(body.messages[0].content);
  prompts.push(`${system}\n${body.messages[1].content}`);
  let content: Record<string, unknown>;
  if (system.includes('A marketing email')) content = { title: 'Spring email', subject: 'Spring rooms, 20% off', preheader: 'Book before 31 March', banner_title: 'Spring sale', banner_subtitle: '20% off every room', body: emailBody, cta: 'Book now', variants: ['a', 'b'] };
  else if (system.includes('SEO-optimised blog article')) content = { title: 'Best Lakeside Hotel in Pokhara', slug: 'Best Lakeside Hotel Pokhara!', meta_description: 'Planning a Pokhara trip? See why our lakeside hotel is loved by travellers, with lake views, free breakfast and easy booking.', hashtags: ['lakeside hotel pokhara', 'pokhara rooms'], body: '# Best Lakeside Hotel in Pokhara\n\nIntro about a **lakeside hotel in Pokhara**.\n\n## Rooms\n### Deluxe\nText. See [our rooms](https://lakehotel.test/rooms).\n\n[button: Contact us](https://lakehotel.test/contact)', outline: ['Rooms', 'Deluxe'], notes: 'Add a photo of the lake view.' };
  else content = { title: 'Spring WA', header: 'Spring sale is on', body: 'Hi {{customer.fullName|there}}! *20% off* all rooms.\n\n• Free breakfast\n• Lake view', footer: 'Valid until 31 March', buttons: [{ type: 'URL', text: 'Book now', url: 'https://lakehotel.test/book' }, { type: 'QUICK_REPLY', text: 'Contact us' }, { type: 'URL', text: 'Too long a button label here', url: 'not-a-link' }], cta: 'Book now' };
  return json({ model: 'gpt-4o-mini', choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 50, completion_tokens: 50 } });
});

let spy: ReturnType<typeof mock>;
beforeAll(async () => { spy = mock(); await registerAllJobs(); });
afterAll(() => spy.mockRestore());

const setup = async () => {
  const org = await registerOrg();
  await request(app).put('/api/v1/integrations/openai').set(auth(org.token)).send({ credentials: { apiKey: 'sk-test-abcdefghijklmnop' } }).expect(200);
  await request(app).patch('/api/v1/organizations/current').set(auth(org.token)).send({ settings: { brand: { website: 'lakehotel.test', logoUrl: 'https://lakehotel.test/logo.png', color: '#0f766e' } } }).expect(200);
  return org;
};
const generate = (token: string, type: string) => request(app).post('/api/v1/marketing/generate').set(auth(token)).send({ type, brief: { goal: 'Spring bookings' } }).expect(201).then((r) => r.body.data);

describe('designed marketing content', () => {
  it('rejects an unsafe logo link or colour in brand settings', async () => {
    const { token } = await registerOrg();
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { brand: { logoUrl: 'javascript:alert(1)' } } }).expect(400);
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { brand: { color: 'red' } } }).expect(400);
  });

  it('turns an AI email into a branded design, and keeps the source for regenerating', async () => {
    const { token } = await setup();
    const c = await generate(token, 'email_campaign');
    const v = c.versions[0];
    expect(prompts.at(-1)).toContain('[button: Label](https://link)');
    expect(v.body).toContain('Book before 31 March'); // inbox preview line
    expect(v.body).toContain('background:#0f766e'); // brand colour banner and button
    expect(v.body).toContain('<img src="https://lakehotel.test/logo.png"');
    expect(v.body).toContain('Spring sale');
    expect(v.body).toMatch(/<h2[^>]*>Why you&#39;ll love it<\/h2>/);
    expect(v.body).toContain('<strong>20% off</strong>');
    expect(v.body).toMatch(/<a href="https:\/\/lakehotel.test\/book"[^>]*>Book now<\/a>/);
    expect(v.body).toContain('href="{{unsubscribeUrl}}"');
    // A link the AI made up becomes a visible placeholder, with a warning to replace it.
    expect(v.body).not.toContain('invented-partner');
    expect(v.body).toContain('https://example.com/add-your-link');
    expect(v.warnings.some((w: string) => w.includes('placeholder link'))).toBe(true);
    expect(v.bodySource).toContain('[button: Book now](https://lakehotel.test/book)');

    await request(app).post(`/api/v1/marketing/${c._id}/regenerate`).set(auth(token)).send({ instructions: 'shorter' }).expect(200);
    expect(prompts.at(-1)).toContain('[button: Book now]'); // the AI revises its own text, not the HTML
  });

  it('writes an SEO blog post with meta description, slug, keywords and article HTML', async () => {
    const { token } = await setup();
    const v = (await generate(token, 'blog_post')).versions[0];
    expect(v.slug).toBe('best-lakeside-hotel-pokhara');
    expect(v.metaDescription.length).toBeGreaterThan(100);
    expect(v.body).toMatch(/^<article/);
    expect(v.body).toMatch(/<h1[^>]*>Best Lakeside Hotel in Pokhara<\/h1>/);
    expect(v.body).toMatch(/<h3[^>]*>Deluxe<\/h3>/);
    expect(v.body).toContain('href="https://lakehotel.test/rooms"');
    expect(v.notes).toContain('photo');
  });

  it('gives WhatsApp messages a header, footer and valid buttons for the template', async () => {
    const { token } = await setup();
    const v = (await generate(token, 'whatsapp_message')).versions[0];
    expect(v).toMatchObject({ header: 'Spring sale is on', footer: 'Valid until 31 March' });
    expect(v.body).toContain('*20% off*');
    expect(v.buttons).toEqual([{ type: 'URL', text: 'Book now', url: 'https://lakehotel.test/book' }, { type: 'QUICK_REPLY', text: 'Contact us' }]);
  });

  it('offers ready-made email designs in the brand style', async () => {
    const { token } = await setup();
    const r = await request(app).get('/api/v1/email/templates/starters').set(auth(token)).expect(200);
    const keys = r.body.data.map((s: { key: string }) => s.key);
    expect(keys).toEqual(['promotion', 'newsletter', 'welcome', 'follow_up', 'event']);
    const promo = r.body.data[0];
    expect(promo.html).toContain('background:#0f766e');
    expect(promo.html).toContain('https://lakehotel.test/logo.png');
    expect(promo.html).toMatch(/<a href="https:\/\/lakehotel.test"[^>]*>Get the offer<\/a>/);
    expect(promo.html).toContain('href="{{unsubscribeUrl}}"');
    expect(promo.text).toContain('Get the offer: https://lakehotel.test');
    // A saved design can be sent like any template (the starter route is not mistaken for a template id).
    await request(app).post('/api/v1/email/templates').set(auth(token)).send({ name: 'Spring promo', subject: promo.subject, html: promo.html, category: 'marketing' }).expect(201);
  });
});

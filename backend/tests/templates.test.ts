import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, PASSWORD, uniq } from './helpers';
import { MarketingContentModel } from '../src/modules/ai-marketing/marketing-content.model';
import { registerAllJobs } from '../src/jobs';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { MessageModel } from '../src/modules/conversations/message.model';
import { WhatsAppTemplateModel } from '../src/modules/whatsapp/whatsapp-template.model';
import { applyTemplateStatus } from '../src/modules/whatsapp/whatsapp.service';

const realFetch = globalThis.fetch;
const graph: { method: string; url: string; body?: any }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
let spy: ReturnType<typeof vi.spyOn>;
/** When set, Meta answers template deletes with this error. */
let deleteFails: { status: number; error: Record<string, unknown> } | null = null;
beforeAll(async () => {
  await registerAllJobs();
  spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith('https://graph.facebook.com')) return realFetch(input, init);
    graph.push({ method: init?.method ?? 'GET', url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (/\/\d+\?fields=display_phone_number/.test(url)) return json({ id: '1', display_phone_number: '+1 555', verified_name: 'Biz' });
    if (url.includes('/message_templates') && init?.method === 'DELETE' && deleteFails) return new Response(JSON.stringify({ error: deleteFails.error }), { status: deleteFails.status, headers: { 'content-type': 'application/json' } });
    if (url.includes('/message_templates') && init?.method === 'POST') return json({ id: `tpl${Date.now()}`, status: 'APPROVED', category: 'UTILITY' });
    return json({ success: true, data: [] });
  });
});
afterAll(() => spy.mockRestore());

/** Invites someone with a role and returns their session. */
const addMember = async (adminToken: string, role: string) => {
  const inv = await request(app).post('/api/v1/users/invitations').set(auth(adminToken)).send({ email: `${role}${uniq()}@t.dev`, role });
  const token = new URL(inv.body.data.inviteLink).searchParams.get('token');
  const acc = await request(app).post('/api/v1/auth/accept-invitation').send({ token, fullName: `A ${role}`, password: PASSWORD });
  return { token: acc.body.data.accessToken as string, id: acc.body.data.user.id as string };
};

describe('templates: no approval, creators edit and delete their own', () => {
  it('email templates', async () => {
    const admin = await registerOrg();
    const ana = await addMember(admin.token, 'marketing_manager');
    const bob = await addMember(admin.token, 'marketing_manager');
    const t = await request(app).post('/api/v1/email/templates').set(auth(ana.token)).send({ name: `Welcome ${uniq()}`, subject: 'Hi', html: '<p>Hi</p>', category: 'marketing' });
    expect(t.status).toBe(201);
    const id = t.body.data._id;
    const list = (tok: string) => request(app).get('/api/v1/email/templates').set(auth(tok)).then((r) => r.body.data.find((x: { _id: string }) => x._id === id));
    expect((await list(ana.token)).canEdit).toBe(true);
    expect((await list(bob.token)).canEdit).toBe(false);
    expect((await list(admin.token)).canEdit).toBe(true);
    expect((await request(app).patch(`/api/v1/email/templates/${id}`).set(auth(bob.token)).send({ subject: 'Hacked' })).status).toBe(403);
    expect((await request(app).delete(`/api/v1/email/templates/${id}`).set(auth(bob.token))).status).toBe(403);
    expect((await request(app).patch(`/api/v1/email/templates/${id}`).set(auth(ana.token)).send({ subject: 'Hello' })).body.data.subject).toBe('Hello');
    expect((await request(app).patch(`/api/v1/email/templates/${id}`).set(auth(admin.token)).send({ subject: 'Hello all' })).status).toBe(200);
    expect((await request(app).delete(`/api/v1/email/templates/${id}`).set(auth(ana.token))).status).toBe(200);
  });

  it('WhatsApp templates: created by marketing users, edited and deleted through Meta', async () => {
    const admin = await registerOrg();
    await request(app).put('/api/v1/integrations/whatsapp').set(auth(admin.token)).send({ credentials: { accessToken: 'EAAG-test-token-abcdefghijk', appSecret: 'app-secret-templates' }, config: { phoneNumberId: String(Math.floor(Math.random() * 1e12)), wabaId: '222' } }).expect(200);
    const ana = await addMember(admin.token, 'marketing_manager');
    const bob = await addMember(admin.token, 'marketing_manager');
    const name = `order_update_${uniq()}`;
    const c = await request(app).post('/api/v1/whatsapp/templates').set(auth(ana.token)).send({ name, language: 'en_US', category: 'UTILITY', bodyText: 'Hi {{1}}, your order is ready.', examples: ['Asha'] });
    expect(c.status).toBe(201);
    const mine = (await request(app).get('/api/v1/whatsapp/templates').set(auth(ana.token))).body.data.find((x: { name: string }) => x.name === name);
    expect(mine).toMatchObject({ canEdit: true, createdBy: { fullName: 'A marketing_manager' } });
    expect((await request(app).get('/api/v1/whatsapp/templates').set(auth(bob.token))).body.data.find((x: { name: string }) => x.name === name).canEdit).toBe(false);

    expect((await request(app).patch(`/api/v1/whatsapp/templates/${mine._id}`).set(auth(bob.token)).send({ bodyText: 'x' })).status).toBe(403);
    const e = await request(app).patch(`/api/v1/whatsapp/templates/${mine._id}`).set(auth(ana.token)).send({ bodyText: 'Hi {{1}}, your order is on the way.', examples: ['Asha'] });
    expect(e.status).toBe(200);
    expect(e.body.data.status).toBe('PENDING'); // Meta checks the change
    const edit = graph.find((g) => g.method === 'POST' && g.url.endsWith(`/${mine.providerId}`));
    expect(edit!.body.components[0]).toMatchObject({ type: 'BODY', text: 'Hi {{1}}, your order is on the way.' });
    // Being reviewed again: Meta does not allow another edit yet.
    expect((await request(app).patch(`/api/v1/whatsapp/templates/${mine._id}`).set(auth(ana.token)).send({ bodyText: 'Again' })).status).toBe(400);

    expect((await request(app).delete(`/api/v1/whatsapp/templates/${mine._id}`).set(auth(bob.token))).status).toBe(403);
    expect((await request(app).delete(`/api/v1/whatsapp/templates/${mine._id}`).set(auth(ana.token))).status).toBe(200);
    expect(graph.some((g) => g.method === 'DELETE' && g.url.includes(`hsm_id=${mine.providerId}`))).toBe(true);
    expect((await request(app).get('/api/v1/whatsapp/templates').set(auth(ana.token))).body.data.find((x: { name: string }) => x.name === name)).toBeUndefined();
  });

  it('WhatsApp template delete needs no approval and works even when Meta rejects the token', async () => {
    const admin = await registerOrg();
    await request(app).put('/api/v1/integrations/whatsapp').set(auth(admin.token)).send({ credentials: { accessToken: 'EAAG-test-token-abcdefghijk', appSecret: 'app-secret-templates' }, config: { phoneNumberId: String(Math.floor(Math.random() * 1e12)), wabaId: '333' } }).expect(200);
    const make = async () => {
      const name = `promo_${uniq()}`;
      await request(app).post('/api/v1/whatsapp/templates').set(auth(admin.token)).send({ name, language: 'en_US', category: 'UTILITY', bodyText: 'Hello' }).expect(201);
      return (await request(app).get('/api/v1/whatsapp/templates').set(auth(admin.token))).body.data.find((x: { name: string }) => x.name === name);
    };
    const gone = async (id: string) => !(await request(app).get('/api/v1/whatsapp/templates').set(auth(admin.token))).body.data.some((x: { _id: string }) => x._id === id);

    // Meta already removed it (WhatsApp Manager): counts as removed, no warning.
    const a = await make();
    deleteFails = { status: 400, error: { message: 'Template does not exist', code: 100 } };
    const ra = await request(app).delete(`/api/v1/whatsapp/templates/${a._id}`).set(auth(admin.token));
    expect(ra.status).toBe(200);
    expect(ra.body.data).toEqual({ deleted: true, removedFromWhatsApp: true });

    // Token rejected: deleted here anyway, with a warning instead of an error.
    const b = await make();
    deleteFails = { status: 401, error: { message: 'Error validating access token', code: 190 } };
    const rb = await request(app).delete(`/api/v1/whatsapp/templates/${b._id}`).set(auth(admin.token));
    deleteFails = null;
    expect(rb.status).toBe(200);
    expect(rb.body.data).toMatchObject({ deleted: true, removedFromWhatsApp: false });
    expect(rb.body.data.warning).toMatch(/access token/);
    expect(await gone(a._id)).toBe(true);
    expect(await gone(b._id)).toBe(true);
  });

  it('instant WhatsApp templates: no review, never pending, sent as a normal message inside 24 hours', async () => {
    const admin = await registerOrg();
    await request(app).put('/api/v1/integrations/whatsapp').set(auth(admin.token)).send({ credentials: { accessToken: 'EAAG-test-token-abcdefghijk', appSecret: 'app-secret-templates' }, config: { phoneNumberId: String(Math.floor(Math.random() * 1e12)), wabaId: '444' } }).expect(200);
    const ana = await addMember(admin.token, 'marketing_manager');
    const name = `thanks_${uniq()}`;
    const before = graph.length;
    const c = await request(app).post('/api/v1/whatsapp/templates').set(auth(ana.token)).send({ mode: 'instant', name, language: 'en_US', category: 'UTILITY', headerText: 'Thank you', bodyText: 'Hi {{1}}, your table is booked.', footerText: 'See you soon', examples: ['Asha'] });
    expect(c.status).toBe(201);
    expect(c.body.data.status).toBe('READY');
    expect(graph.slice(before).some((g) => g.url.includes('message_templates'))).toBe(false); // nothing sent to Meta
    const usable = (await request(app).get('/api/v1/whatsapp/templates?usable=true').set(auth(ana.token))).body.data;
    const t = usable.find((x: { name: string }) => x.name === name);
    expect(t).toMatchObject({ source: 'instant', status: 'READY', canEdit: true });

    // Edit as often as you like: stays ready.
    const e = await request(app).patch(`/api/v1/whatsapp/templates/${t._id}`).set(auth(ana.token)).send({ headerText: 'Thank you', bodyText: 'Hi {{1}}, your table for tonight is booked.', footerText: 'See you soon', examples: ['Asha'] });
    expect(e.status).toBe(200);
    expect(e.body.data.status).toBe('READY');
    expect((await request(app).patch(`/api/v1/whatsapp/templates/${t._id}`).set(auth(ana.token)).send({ bodyText: 'Again {{1}}', examples: ['x'] })).status).toBe(200);
    await request(app).patch(`/api/v1/whatsapp/templates/${t._id}`).set(auth(ana.token)).send({ headerText: 'Thank you', bodyText: 'Hi {{1}}, your table for tonight is booked.', footerText: 'See you soon', examples: ['Asha'] }).expect(200);

    const cust = (await request(app).post('/api/v1/customers').set(auth(admin.token)).send({ fullName: 'Asha Rai', phone: `+97798${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}` })).body.data;
    const send = () => request(app).post('/api/v1/whatsapp/send').set(auth(admin.token)).send({ customerId: cust._id, message: { type: 'template', template: { name, language: 'en_US', components: [{ type: 'body', parameters: [{ type: 'text', text: '{{customer.firstName}}' }] }] } } });
    // Not messaged in 24 hours: WhatsApp needs a Meta-approved template, so this is refused clearly.
    expect((await send()).status).toBe(422);
    await CustomerModel.updateOne({ _id: cust._id }, { lastInboundAt: new Date() });
    const ok = await send();
    expect(ok.status).toBe(201);
    const msg = await MessageModel.findById(ok.body.data._id).lean();
    expect(msg!.type).toBe('text');
    expect(msg!.body).toBe('*Thank you*\n\nHi Asha, your table for tonight is booked.\n\n_See you soon_');

    // Test to myself before I ever wrote to the business: explained, with a link that opens the 24 hours.
    const test = await request(app).post('/api/v1/messaging/test').set(auth(admin.token)).send({ channel: 'whatsapp', to: `+97798${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, whatsapp: { type: 'template', template: { name, language: 'en_US', components: [{ type: 'body', parameters: [{ type: 'text', text: 'Me' }] }] } } });
    expect(test.status).toBe(422);
    expect(test.body.error.message).toMatch(/Send "Hi" from your WhatsApp/);
    expect(test.body.error.details).toMatchObject({ code: 'INSTANT_OUTSIDE_WINDOW' });

    // Syncing with Meta keeps instant templates.
    await request(app).post('/api/v1/whatsapp/templates/sync').set(auth(admin.token)).expect(200);
    expect(await WhatsAppTemplateModel.exists({ _id: t._id })).toBeTruthy();
    const d = await request(app).delete(`/api/v1/whatsapp/templates/${t._id}`).set(auth(ana.token));
    expect(d.body.data).toEqual({ deleted: true, removedFromWhatsApp: true });
  });

  it('an instant template can be sent to WhatsApp for review, keeping its text', async () => {
    const admin = await registerOrg();
    await request(app).put('/api/v1/integrations/whatsapp').set(auth(admin.token)).send({ credentials: { accessToken: 'EAAG-test-token-abcdefghijk', appSecret: 'app-secret-templates' }, config: { phoneNumberId: String(Math.floor(Math.random() * 1e12)), wabaId: '666' } }).expect(200);
    const name = `offer_${uniq()}`;
    const c = await request(app).post('/api/v1/whatsapp/templates').set(auth(admin.token)).send({ mode: 'instant', name, language: 'en_US', category: 'UTILITY', bodyText: 'Hi {{1}}, our new menu is out.' }).expect(201);
    const id = c.body.data.id;
    expect((await request(app).post(`/api/v1/whatsapp/templates/${id}/submit`).set(auth(admin.token)).send({})).status).toBe(400); // reviewers need an example
    const r = await request(app).post(`/api/v1/whatsapp/templates/${id}/submit`).set(auth(admin.token)).send({ examples: ['Asha'] });
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ name, source: 'meta' });
    expect(r.body.data.providerId).toBeTruthy();
    const sent = graph.filter((g) => g.method === 'POST' && g.url.includes('/666/message_templates')).at(-1)!;
    expect(sent.body).toMatchObject({ name, category: 'UTILITY' });
    expect(sent.body.components[0]).toMatchObject({ type: 'BODY', text: 'Hi {{1}}, our new menu is out.', example: { body_text: [['Asha']] } });
    expect((await request(app).post(`/api/v1/whatsapp/templates/${id}/submit`).set(auth(admin.token)).send({})).status).toBe(400); // already with WhatsApp
  });

  it('Meta-reviewed templates leave Pending on their own when Meta decides', async () => {
    const admin = await registerOrg();
    await request(app).put('/api/v1/integrations/whatsapp').set(auth(admin.token)).send({ credentials: { accessToken: 'EAAG-test-token-abcdefghijk', appSecret: 'app-secret-templates' }, config: { phoneNumberId: String(Math.floor(Math.random() * 1e12)), wabaId: '555' } }).expect(200);
    const name = `review_${uniq()}`;
    await request(app).post('/api/v1/whatsapp/templates').set(auth(admin.token)).send({ name, language: 'en_US', category: 'UTILITY', bodyText: 'Hello' }).expect(201);
    const t = await WhatsAppTemplateModel.findOne({ name }).lean();
    await WhatsAppTemplateModel.updateOne({ _id: t!._id }, { status: 'PENDING' });
    expect(await applyTemplateStatus(String(t!.organizationId), { event: 'APPROVED', message_template_id: t!.providerId!, reason: 'NONE' })).toBe(true);
    expect((await WhatsAppTemplateModel.findById(t!._id).lean())!.status).toBe('APPROVED');
  });

  it('AI-written templates: owner edits after use and deletes; others cannot', async () => {
    const admin = await registerOrg();
    const me = (await request(app).get('/api/v1/auth/me').set(auth(admin.token))).body.data;
    const ana = await addMember(admin.token, 'marketing_manager');
    const bob = await addMember(admin.token, 'marketing_manager');
    const doc = await MarketingContentModel.create({
      organizationId: me.organization.id, type: 'whatsapp_message', title: 'Menu launch', createdBy: ana.id, status: 'used', currentVersion: 1, approvedVersion: 1,
      versions: [{ n: 1, source: 'ai', title: 'Menu launch', body: 'New menu today!', createdBy: ana.id }],
    });
    const id = String(doc._id);
    expect((await request(app).get(`/api/v1/marketing/${id}`).set(auth(bob.token))).body.data.canEdit).toBe(false);
    expect((await request(app).put(`/api/v1/marketing/${id}/content`).set(auth(bob.token)).send({ body: 'x' })).status).toBe(403);
    const edited = await request(app).put(`/api/v1/marketing/${id}/content`).set(auth(ana.token)).send({ body: 'New menu from Friday!' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.status).toBe('approved'); // still ready to use, no approval
    expect((await request(app).delete(`/api/v1/marketing/${id}`).set(auth(bob.token))).status).toBe(403);
    expect((await request(app).delete(`/api/v1/marketing/${id}`).set(auth(ana.token))).status).toBe(200);
    expect(await MarketingContentModel.exists({ _id: id })).toBeNull();
  });
});

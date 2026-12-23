import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, PASSWORD } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { complianceWarnings } from '../src/modules/ai-marketing/marketing.service';

const realFetch = globalThis.fetch;
const prompts: string[] = [];
/** Test double for the OpenAI HTTP API only. */
const mockOpenAI = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (!url.startsWith('https://api.openai.com/v1')) return realFetch(input, init);
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  if (url.endsWith('/models')) return json({ data: [] });
  const body = JSON.parse(String(init!.body));
  const system = String(body.messages[0].content);
  prompts.push(system + '\n' + body.messages[1].content);
  const revising = String(body.messages[1].content).includes('Revision instructions');
  let content: Record<string, unknown>;
  if (system.includes('A marketing email')) content = { title: 'Spring sale email', subject: revising ? 'Shorter spring subject' : 'Spring is here, {{customer.fullName|friend}}!', body: '<p>Hi {{customer.fullName|there}},</p><p>Enjoy 20% off until 31 March. Terms apply.</p>', cta: 'Shop now', variants: ['Spring savings inside', 'Your spring treat'] };
  else if (system.includes('A WhatsApp marketing message')) content = { title: 'Spring WA', body: 'Hi {{customer.fullName|there}}! Our spring menu is here. Reply MENU to see it.', cta: 'Reply MENU' };
  else content = { title: 'Post', body: 'Guaranteed results, 100% risk-free!', hashtags: ['spring', 'sale now'], cta: 'Learn more' };
  return json({ model: 'gpt-4o-mini', choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 50, completion_tokens: 50 } });
});

let spy: ReturnType<typeof mockOpenAI>;
beforeAll(async () => { spy = mockOpenAI(); await registerAllJobs(); });
afterAll(() => spy.mockRestore());

const setup = async () => {
  const org = await registerOrg();
  await request(app).put('/api/v1/integrations/openai').set(auth(org.token)).send({ credentials: { apiKey: 'sk-test-abcdefghijklmnop' } }).expect(200);
  await request(app).patch('/api/v1/organizations/current').set(auth(org.token)).send({ settings: { brand: { voice: 'Playful and warm', competitors: 'MegaCorp' } } }).expect(200);
  return org;
};

describe('AI marketing', () => {
  it('flags risky claims and discounts without terms', () => {
    expect(complianceWarnings(['Guaranteed results, 100% risk-free!']).length).toBeGreaterThanOrEqual(3);
    expect(complianceWarnings(['50% off everything'])).toContain('Mentions a discount without validity terms or conditions');
    expect(complianceWarnings(['Hello friend'])).toEqual([]);
  });

  it('generates brand-grounded content, versions edits and regenerations, restores versions', async () => {
    const { token } = await setup();
    const g = await request(app).post('/api/v1/marketing/generate').set(auth(token)).send({ type: 'social_post', brief: { goal: 'Promote spring sale', platform: 'instagram' } });
    expect(g.status).toBe(201);
    expect(prompts.at(-1)).toContain('Playful and warm');
    expect(prompts.at(-1)).toContain('never name or disparage them');
    const v1 = g.body.data.versions[0];
    expect(v1.hashtags).toEqual(['#spring', '#salenow']);
    expect(v1.warnings.length).toBeGreaterThan(0);
    const id = g.body.data._id;
    const edited = await request(app).put(`/api/v1/marketing/${id}/content`).set(auth(token)).send({ body: 'New spring collection this week.' });
    expect(edited.body.data.currentVersion).toBe(2);
    expect(edited.body.data.versions[1]).toMatchObject({ source: 'human', body: 'New spring collection this week.', warnings: [] });
    const regen = await request(app).post(`/api/v1/marketing/${id}/regenerate`).set(auth(token)).send({ instructions: 'Make it shorter' });
    expect(regen.body.data.currentVersion).toBe(3);
    const restored = await request(app).post(`/api/v1/marketing/${id}/restore/2`).set(auth(token));
    expect(restored.body.data.currentVersion).toBe(2);
  });

  it('WhatsApp and email templates are ready to use as soon as they are generated: no approval', async () => {
    const { token } = await setup();
    const mail = await request(app).post('/api/v1/marketing/generate').set(auth(token)).send({ type: 'email_campaign', brief: { goal: 'Spring sale' } });
    expect(mail.body.data).toMatchObject({ status: 'approved', approvedVersion: 1 });
    const wa = await request(app).post('/api/v1/marketing/generate').set(auth(token)).send({ type: 'whatsapp_message', brief: { goal: 'Menu launch' } });
    expect(wa.body.data.status).toBe('approved');
    // Editing or regenerating keeps it ready (the new version becomes the approved one).
    const edited = await request(app).put(`/api/v1/marketing/${mail.body.data._id}/content`).set(auth(token)).send({ body: '<p>Spring sale: 20% off this week</p>' });
    expect(edited.body.data).toMatchObject({ status: 'approved', approvedVersion: 2 });
    const regen = await request(app).post(`/api/v1/marketing/${wa.body.data._id}/regenerate`).set(auth(token)).send({});
    expect(regen.body.data).toMatchObject({ status: 'approved', approvedVersion: 2 });
    // Usable right away, and nothing lands in the approvals queue.
    const seg = await request(app).post('/api/v1/segments').set(auth(token)).send({ name: 'All', rules: { match: 'all', conditions: [{ field: 'leadStatus', operator: 'exists' }] } });
    const camp = await request(app).post(`/api/v1/marketing/${mail.body.data._id}/to-campaign`).set(auth(token)).send({ audience: { type: 'segment', segmentId: seg.body.data._id } });
    expect(camp.status).toBe(201);
    expect((await request(app).get('/api/v1/approvals?type=marketing_content').set(auth(token))).body.data).toHaveLength(0);
    // Public content (social posts) still follows its own approval rule.
    const post = await request(app).post('/api/v1/marketing/generate').set(auth(token)).send({ type: 'social_post', brief: { goal: 'x' } });
    expect(post.body.data.status).toBe('draft');
    expect((await request(app).post(`/api/v1/marketing/${post.body.data._id}/submit`).set(auth(token))).body.data.approvalRequired).toBe(true);
  });

  it('with template approval turned on: requires approval before use, locks while pending, and turns approved email copy into a draft campaign', async () => {
    const { token } = await setup();
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { approvals: { messageTemplates: true } } }).expect(200);
    const g = await request(app).post('/api/v1/marketing/generate').set(auth(token)).send({ type: 'email_campaign', brief: { goal: 'Spring sale' } });
    const id = g.body.data._id;
    const seg = await request(app).post('/api/v1/segments').set(auth(token)).send({ name: 'All', rules: { match: 'all', conditions: [{ field: 'leadStatus', operator: 'exists' }] } });
    await request(app).post(`/api/v1/marketing/${id}/to-campaign`).set(auth(token)).send({ audience: { type: 'segment', segmentId: seg.body.data._id } }).expect(409);
    const sub = await request(app).post(`/api/v1/marketing/${id}/submit`).set(auth(token));
    expect(sub.body.data.approvalRequired).toBe(true);
    await request(app).put(`/api/v1/marketing/${id}/content`).set(auth(token)).send({ body: '<p>x</p>' }).expect(409);
    const approval = (await request(app).get('/api/v1/approvals?type=marketing_content').set(auth(token))).body.data[0];
    expect(approval.snapshot.subject).toContain('Spring is here');
    await request(app).post(`/api/v1/approvals/${approval._id}/decision`).set(auth(token)).send({ status: 'approved' }).expect(200);
    expect((await request(app).get(`/api/v1/marketing/${id}`).set(auth(token))).body.data.status).toBe('approved');
    const camp = await request(app).post(`/api/v1/marketing/${id}/to-campaign`).set(auth(token)).send({ audience: { type: 'segment', segmentId: seg.body.data._id } });
    expect(camp.status).toBe(201);
    expect(camp.body.data).toMatchObject({ status: 'draft', channel: 'email' });
    expect(camp.body.data.content.email.subject).toContain('Spring is here');
    const after = (await request(app).get(`/api/v1/marketing/${id}`).set(auth(token))).body.data;
    expect(after.status).toBe('used');
    expect(after.usedIn[0].kind).toBe('campaign');
  });

  it('rejected content cannot be used; WhatsApp copy cannot become an email campaign', async () => {
    const { token } = await setup();
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { approvals: { messageTemplates: true } } }).expect(200);
    const g = await request(app).post('/api/v1/marketing/generate').set(auth(token)).send({ type: 'whatsapp_message', brief: { goal: 'Menu launch' } });
    const id = g.body.data._id;
    await request(app).post(`/api/v1/marketing/${id}/submit`).set(auth(token)).expect(200);
    const approval = (await request(app).get('/api/v1/approvals?type=marketing_content').set(auth(token))).body.data[0];
    await request(app).post(`/api/v1/approvals/${approval._id}/decision`).set(auth(token)).send({ status: 'rejected', note: 'Off-brand' }).expect(200);
    await request(app).post(`/api/v1/marketing/${id}/to-whatsapp-template`).set(auth(token)).send({ name: 'spring_menu' }).expect(409);
    // Rejected content can be revised and resubmitted
    await request(app).put(`/api/v1/marketing/${id}/content`).set(auth(token)).send({ body: 'New menu is live!' }).expect(200);
  });

  it('auto-approves when the organization does not require approval for AI content', async () => {
    const { token } = await setup();
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { approvals: { aiPublicContent: false } } }).expect(200);
    const g = await request(app).post('/api/v1/marketing/generate').set(auth(token)).send({ type: 'social_post', brief: { goal: 'x' } });
    const sub = await request(app).post(`/api/v1/marketing/${g.body.data._id}/submit`).set(auth(token));
    expect(sub.body.data).toMatchObject({ approvalRequired: false, content: { status: 'approved' } });
  });

  it('viewers cannot generate content', async () => {
    const { token } = await setup();
    const inv = await request(app).post('/api/v1/users/invitations').set(auth(token)).send({ email: `v${Date.now()}@t.dev`, role: 'viewer' });
    const inviteToken = new URL(inv.body.data.inviteLink).searchParams.get('token');
    const acc = await request(app).post('/api/v1/auth/accept-invitation').send({ token: inviteToken, fullName: 'View Er', password: PASSWORD });
    const r = await request(app).post('/api/v1/marketing/generate').set(auth(acc.body.data.accessToken)).send({ type: 'social_post', brief: {} });
    expect(r.status).toBe(403);
  });
});

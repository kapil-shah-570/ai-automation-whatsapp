import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { getQueue, QUEUES } from '../src/queue/queues';
import { SocialPostModel } from '../src/modules/social/social-post.model';
import { IntegrationModel } from '../src/modules/integrations/integration.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { syncMetrics } from '../src/modules/social/social.service';
import { MarketingContentModel } from '../src/modules/ai-marketing/marketing-content.model';

const realFetch = globalThis.fetch;
const calls: { url: string; method: string; body: string }[] = [];
let fbFeedStatus = 200;
let igFail = false;
let onLinkedInPost: (() => Promise<void>) | null = null;
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

/** Test doubles for the Meta Graph API and LinkedIn REST API only. */
const mockSocial = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method ?? 'GET';
  if (url.startsWith('https://graph.facebook.com')) {
    calls.push({ url, method, body: String(init?.body ?? '') });
    if (url.includes('/debug_token')) return json(200, { data: { expires_at: Math.floor(Date.now() / 1000) + 50 * 86400 } });
    if (/\/v\d+\.0\/\d+\?fields=id,name/.test(url)) return json(200, { id: '111', name: 'Kathmandu Cafe' });
    if (/\/v\d+\.0\/\d+\?fields=id,username/.test(url)) return json(200, { id: '222', username: 'ktmcafe' });
    if (url.endsWith('/feed') && method === 'POST') return fbFeedStatus === 200 ? json(200, { id: `111_${Date.now()}` }) : json(fbFeedStatus, { error: { message: 'Service temporarily unavailable', code: 2 } });
    if (url.endsWith('/photos') && method === 'POST') return json(200, { id: 'photo1', post_id: `111_${Date.now()}` });
    if (url.endsWith('/media') && method === 'POST') return igFail ? json(400, { error: { message: 'Invalid image URL', code: 100 } }) : json(200, { id: 'container1' });
    if (url.includes('container1?fields=status_code')) return json(200, { status_code: 'FINISHED' });
    if (url.endsWith('/media_publish')) return json(200, { id: 'igmedia1' });
    if (url.includes('igmedia1?fields=permalink')) return json(200, { permalink: 'https://instagram.com/p/abc' });
    if (url.includes('fields=reactions')) return json(200, { reactions: { summary: { total_count: 12 } }, comments: { summary: { total_count: 3 } }, shares: { count: 2 } });
    return json(404, { error: { message: `unexpected ${url}`, code: 100 } });
  }
  if (url.startsWith('https://api.linkedin.com')) {
    calls.push({ url, method, body: String(init?.body ?? '') });
    if (url.includes('/organizations/')) return json(200, { localizedName: 'KTM Cafe Pvt Ltd' });
    if (url.endsWith('/posts')) await onLinkedInPost?.();
    if (url.endsWith('/posts')) return json(201, {}, { 'x-restli-id': 'urn:li:share:999' });
    return json(404, { message: 'unexpected' });
  }
  return realFetch(input, init);
});

const waitFor = async (fn: () => Promise<boolean>, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error('timeout');
};

let spy: ReturnType<typeof mockSocial>;
beforeAll(async () => { spy = mockSocial(); await registerAllJobs(); startWorkers(['social', 'notifications']); });
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });

const setup = async () => {
  const org = await registerOrg();
  const fb = await request(app).put('/api/v1/integrations/facebook').set(auth(org.token)).send({ accountKey: '111', credentials: { pageAccessToken: 'EAAPAGE-token-123456789012345' }, config: { pageId: '111' } });
  const ig = await request(app).put('/api/v1/integrations/instagram').set(auth(org.token)).send({ accountKey: '222', credentials: { accessToken: 'IGTOKEN-123456789012345678' }, config: { igUserId: '222' } });
  const li = await request(app).put('/api/v1/integrations/linkedin').set(auth(org.token)).send({ accountKey: '333', credentials: { accessToken: 'AQX-linkedin-token-1234567890' }, config: { organizationId: '333', tokenExpiresAt: '2027-01-20' } });
  return { ...org, fb, ig, li };
};
const FB = { provider: 'facebook', accountKey: '111' };
const IG = { provider: 'instagram', accountKey: '222' };
const LI = { provider: 'linkedin', accountKey: '333' };

describe('social media', () => {
  it('connects Facebook, Instagram and LinkedIn with live tests, records token expiry, hides tokens', async () => {
    const { token, fb, ig, li } = await setup();
    for (const r of [fb, ig, li]) { expect(r.status).toBe(200); expect(r.body.data.test.ok).toBe(true); }
    expect(JSON.stringify([fb.body, ig.body, li.body])).not.toMatch(/EAAPAGE-token|IGTOKEN-1234|AQX-linkedin/);
    const stored = await IntegrationModel.findOne({ _id: fb.body.data.integration.id }).lean();
    expect(stored!.tokenExpiresAt!.getTime()).toBeGreaterThan(Date.now() + 40 * 86400_000);
    expect((await IntegrationModel.findOne({ _id: li.body.data.integration.id }).lean())!.tokenExpiresAt!.toISOString()).toMatch(/^2027-01-20/);
    const accounts = await request(app).get('/api/v1/social/accounts').set(auth(token));
    expect(accounts.body.data.map((a: { label: string }) => a.label).sort()).toEqual(['KTM Cafe Pvt Ltd', 'Kathmandu Cafe', 'ktmcafe'].sort());
  });

  it('enforces platform rules before scheduling', async () => {
    const { token } = await setup();
    const r = await request(app).post('/api/v1/social/posts').set(auth(token)).send({ text: 'Hello', targets: [IG] });
    expect(r.status).toBe(422);
    expect(r.body.error.details.errors[0]).toMatch(/instagram: Instagram posts need an image/);
    const v = await request(app).post('/api/v1/social/validate').set(auth(token)).send({ text: 'x', mediaUrl: 'http://insecure.example/a.gif', providers: ['linkedin', 'facebook'] });
    expect(v.body.data.linkedin.length).toBeGreaterThan(0);
    expect(v.body.data.facebook).toContain('Image URL must be a public HTTPS .jpg/.jpeg/.png address');
    await request(app).post('/api/v1/social/posts').set(auth(token)).send({ text: 'x', targets: [{ provider: 'facebook', accountKey: 'nope' }] }).expect(400);
  });

  it('requires approval, then publishes to Facebook and LinkedIn and records ids', async () => {
    const { token } = await setup();
    const p = await request(app).post('/api/v1/social/posts').set(auth(token)).send({ text: 'Spring menu is live! #spring', link: 'https://ktmcafe.example/menu', targets: [FB, LI] });
    expect(p.status).toBe(201);
    const sub = await request(app).post(`/api/v1/social/posts/${p.body.data._id}/submit`).set(auth(token)).send({});
    expect(sub.body.data.approvalRequired).toBe(true);
    const a = (await request(app).get('/api/v1/approvals?type=social_post').set(auth(token))).body.data[0];
    let facebookWhenLinkedInRan: string | null | undefined;
    onLinkedInPost = async () => { facebookWhenLinkedInRan = (await SocialPostModel.findById(p.body.data._id).lean())!.targets.find((t) => t.provider === 'facebook')!.status; };
    await request(app).post(`/api/v1/approvals/${a._id}/decision`).set(auth(token)).send({ status: 'approved' }).expect(200);
    await waitFor(async () => (await SocialPostModel.findById(p.body.data._id).lean())?.status === 'published');
    onLinkedInPost = null;
    expect(facebookWhenLinkedInRan).toBe('published'); // saved before the next account, so a restart cannot post twice
    const post = await SocialPostModel.findById(p.body.data._id).lean();
    expect(post!.targets.find((t) => t.provider === 'facebook')!.externalId).toMatch(/^111_/);
    expect(post!.targets.find((t) => t.provider === 'linkedin')!.url).toBe('https://www.linkedin.com/feed/update/urn:li:share:999');
    const liCall = calls.filter((c) => c.url.endsWith('/posts')).at(-1)!;
    expect(JSON.parse(liCall.body)).toMatchObject({ author: 'urn:li:organization:333', lifecycleState: 'PUBLISHED', content: { article: { source: 'https://ktmcafe.example/menu' } } });
    expect(JSON.parse(liCall.body).commentary).toContain('\\#spring'); // LinkedIn reserved chars escaped

    await syncMetrics();
    const synced = await SocialPostModel.findById(p.body.data._id).lean();
    expect(synced!.targets.find((t) => t.provider === 'facebook')!.metrics).toMatchObject({ likes: 12, comments: 3, shares: 2 });
  });

  it('reports partial failure per platform and notifies', async () => {
    const { token, user } = await setup();
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { approvals: { socialPublish: false } } }).expect(200);
    igFail = true;
    const p = await request(app).post('/api/v1/social/posts').set(auth(token)).send({ text: 'Fresh pastries', mediaUrl: 'https://cdn.example/pastry.jpg', targets: [FB, IG] });
    const sub = await request(app).post(`/api/v1/social/posts/${p.body.data._id}/submit`).set(auth(token)).send({});
    expect(sub.body.data.approvalRequired).toBe(false);
    await waitFor(async () => (await SocialPostModel.findById(p.body.data._id).lean())?.status === 'partially_published');
    igFail = false;
    const post = await SocialPostModel.findById(p.body.data._id).lean();
    expect(post!.targets.find((t) => t.provider === 'instagram')).toMatchObject({ status: 'failed', error: 'Instagram: Invalid image URL' });
    expect(calls.some((c) => c.url.endsWith('/111/photos'))).toBe(true); // FB used the photo endpoint for image posts
    await waitFor(async () => !!(await NotificationModel.exists({ organizationId: user.organizationId, category: 'failures' })));
  });

  it('keeps transient failures for retry instead of marking them failed', async () => {
    const { token } = await setup();
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { approvals: { socialPublish: false } } }).expect(200);
    fbFeedStatus = 503;
    const p = await request(app).post('/api/v1/social/posts').set(auth(token)).send({ text: 'Retry me', targets: [FB] });
    await request(app).post(`/api/v1/social/posts/${p.body.data._id}/submit`).set(auth(token)).send({}).expect(200);
    await waitFor(async () => /will retry/.test((await SocialPostModel.findById(p.body.data._id).lean())?.targets[0]?.error ?? ''));
    fbFeedStatus = 200;
    const post = await SocialPostModel.findById(p.body.data._id).lean();
    expect(post!.status).toBe('publishing');
    expect(post!.targets[0]!.status).toBe('pending');
    await request(app).post(`/api/v1/social/posts/${p.body.data._id}/cancel`).set(auth(token)).expect(409); // publishing cannot be cancelled
  });

  it('schedules for later, appears on the calendar, and can be cancelled', async () => {
    const { token } = await setup();
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { approvals: { socialPublish: false } } }).expect(200);
    const when = new Date(Date.now() + 3 * 86400_000);
    const p = await request(app).post('/api/v1/social/posts').set(auth(token)).send({ text: 'Weekend special', targets: [FB] });
    await request(app).post(`/api/v1/social/posts/${p.body.data._id}/submit`).set(auth(token)).send({ scheduledAt: when.toISOString() }).expect(200);
    const delayed = await getQueue(QUEUES.social).getJobs(['delayed']);
    expect(delayed.some((j) => j.data.postId === p.body.data._id)).toBe(true);
    const cal = await request(app).get(`/api/v1/social/calendar?from=${new Date().toISOString()}&to=${new Date(Date.now() + 7 * 86400_000).toISOString()}`).set(auth(token));
    expect(cal.body.data.find((e: { id: string }) => e.id === p.body.data._id)).toMatchObject({ kind: 'social', status: 'scheduled', platforms: ['facebook'] });
    await request(app).post(`/api/v1/social/posts/${p.body.data._id}/cancel`).set(auth(token)).expect(200);
    expect((await getQueue(QUEUES.social).getJobs(['delayed'])).some((j) => j.data.postId === p.body.data._id)).toBe(false);
  });

  it('only approved marketing content can become a post', async () => {
    const { token } = await setup();
    const me = (await request(app).get('/api/v1/auth/me').set(auth(token))).body.data;
    const mc = await new MarketingContentModel({ organizationId: me.organization.id, type: 'social_post', title: 'T', status: 'draft', versions: [{ n: 1, source: 'human', body: 'Hello world', hashtags: ['#hi'] }] }).save();
    await request(app).post(`/api/v1/social/posts/from-marketing/${mc._id}`).set(auth(token)).send({ targets: [FB] }).expect(409);
    await MarketingContentModel.updateOne({ _id: mc._id }, { status: 'approved', approvedVersion: 1 });
    const r = await request(app).post(`/api/v1/social/posts/from-marketing/${mc._id}`).set(auth(token)).send({ targets: [FB] });
    expect(r.status).toBe(201);
    expect(r.body.data.text).toBe('Hello world\n\n#hi');
    expect((await MarketingContentModel.findById(mc._id).lean())!.status).toBe('used');
  });
});

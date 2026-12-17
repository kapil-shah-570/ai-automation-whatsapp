import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, PASSWORD } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { IntegrationModel } from '../src/modules/integrations/integration.model';
import { SocialPostModel } from '../src/modules/social/social-post.model';
import { InsightItemModel } from '../src/modules/social-insights/insight.models';
import { refreshInsights } from '../src/modules/social-insights/insights.service';
import { syncMetrics } from '../src/modules/social/social.service';
import { decryptJson } from '../src/common/utils/crypto';

const realFetch = globalThis.fetch;
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const ok = (data: unknown) => json(200, { data, error: { code: 'ok', message: '' } });
const iso = (daysAgo: number, hourUtc: number) => { const d = new Date(Date.now() - daysAgo * 86_400_000); d.setUTCHours(hourUtc, 0, 0, 0); return d.toISOString(); };
const tt: { init: any[]; refreshes: number } = { init: [], refreshes: 0 }; // eslint-disable-line @typescript-eslint/no-explicit-any
let ideasPrompt = '';

/** Test doubles for the Meta Graph, LinkedIn, TikTok and OpenAI HTTP APIs only. */
const mock = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith('https://graph.facebook.com')) {
    if (url.includes('/debug_token')) return json(200, { data: { expires_at: Math.floor(Date.now() / 1000) + 50 * 86400 } });
    if (/\/111\?fields=id,name/.test(url)) return json(200, { id: '111', name: 'Cafe' });
    if (/\/222\?fields=id,username/.test(url)) return json(200, { id: '222', username: 'cafe' });
    if (url.includes('/111/posts?')) return json(200, { data: [
      { id: '111_1', message: 'Monday coffee deal #coffee #ktm', created_time: iso(3, 9), permalink_url: 'https://fb.com/1', attachments: { data: [{ media_type: 'photo' }] }, reactions: { summary: { total_count: 40 } }, comments: { summary: { total_count: 5 } }, shares: { count: 2 } },
      { id: '111_2', message: 'Our story', created_time: iso(10, 15), permalink_url: 'https://fb.com/2', attachments: { data: [{ media_type: 'video' }] }, reactions: { summary: { total_count: 90 } }, comments: { summary: { total_count: 20 } }, shares: { count: 10 } },
    ] });
    if (url.includes('/222/media?')) return json(200, { data: [
      { id: 'ig1', caption: 'Latte art reel #coffee #latteart', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://ig.com/p/1', timestamp: iso(2, 12), like_count: 300, comments_count: 30 },
      { id: 'ig2', caption: 'Menu photo #coffee #menu', media_type: 'IMAGE', media_product_type: 'FEED', permalink: 'https://ig.com/p/2', timestamp: iso(9, 12), like_count: 50, comments_count: 2 },
      { id: 'ig3', caption: 'Another reel #latteart', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://ig.com/p/3', timestamp: iso(16, 13), like_count: 260, comments_count: 25 },
    ] });
    if (url.includes('business_discovery.username(rivalcafe)')) return json(200, { business_discovery: { username: 'rivalcafe', followers_count: 10000, media: { data: [
      { id: 'r1', caption: 'Carousel of new cakes #dessert #ktmfood', media_type: 'CAROUSEL_ALBUM', permalink: 'https://ig.com/p/r1', timestamp: iso(4, 18), like_count: 800, comments_count: 60 },
      { id: 'r2', caption: 'Quiet morning #ktmfood', media_type: 'IMAGE', permalink: 'https://ig.com/p/r2', timestamp: iso(6, 7), like_count: 200, comments_count: 10 },
    ] } } });
    if (url.includes('business_discovery.username(ghostaccount)')) return json(400, { error: { message: 'Invalid user id', code: 110 } });
    if (url.includes('/ig_hashtag_search?')) return json(200, { data: [{ id: 'h-ktmfood' }] });
    if (url.includes('/h-ktmfood/top_media?')) return json(200, { data: [{ id: 'h1', caption: 'Momo reel everyone loves #ktmfood #momo', media_type: 'VIDEO', permalink: 'https://ig.com/p/h1', timestamp: iso(1, 17), like_count: 5000, comments_count: 400 }] });
    return json(404, { error: { message: `unexpected ${url}`, code: 100 } });
  }
  if (url.startsWith('https://api.linkedin.com')) {
    if (url.includes('/organizations/333')) return json(200, { localizedName: 'Cafe Pvt Ltd' });
    if (url.includes('/rest/posts?author=')) return json(200, { elements: [{ id: 'urn:li:share:1', commentary: 'We are hiring baristas', publishedAt: Date.parse(iso(5, 10)) }, { id: 'urn:li:ugcPost:2', commentary: 'Team photo', publishedAt: Date.parse(iso(12, 10)), content: { media: { id: 'urn:li:image:9' } } }] });
    if (url.includes('organizationalEntityShareStatistics') && url.includes('shares=List(urn%3Ali%3Ashare%3A1)')) return json(200, { elements: [{ share: 'urn:li:share:1', totalShareStatistics: { likeCount: 25, commentCount: 4, shareCount: 3, impressionCount: 1200 } }] });
    if (url.includes('organizationalEntityShareStatistics') && url.includes('ugcPosts=List(urn%3Ali%3AugcPost%3A2)')) return json(200, { elements: [{ ugcPost: 'urn:li:ugcPost:2', totalShareStatistics: { likeCount: 10, commentCount: 1, shareCount: 0, impressionCount: 400 } }] });
    return json(404, { message: 'unexpected' });
  }
  if (url.startsWith('https://open.tiktokapis.com/v2')) {
    const path = url.replace('https://open.tiktokapis.com/v2', '');
    if (path === '/oauth/token/') { tt.refreshes++; return json(200, { access_token: `act.${tt.refreshes}`, expires_in: 86400, refresh_token: 'rft.rotated-refresh-token-0001', open_id: 'open-1', refresh_expires_in: 31536000 }); }
    if (path.startsWith('/user/info/')) return ok({ user: { open_id: 'open-1', display_name: 'Cafe KTM', username: 'cafektm' } });
    if (path === '/post/publish/creator_info/query/') return ok({ privacy_level_options: ['FOLLOWER_OF_CREATOR', 'SELF_ONLY'] });
    if (path === '/post/publish/video/init/' || path === '/post/publish/content/init/') { tt.init.push({ path, body: JSON.parse(String(init!.body)) }); return ok({ publish_id: `v_pub_${tt.init.length}` }); }
    if (path === '/post/publish/status/fetch/') return ok({ status: 'PUBLISH_COMPLETE', publicaly_available_post_id: [7300000000000 + tt.init.length] });
    if (path.startsWith('/video/list/')) return ok({ videos: [{ id: '7301', video_description: 'Behind the counter #barista', share_url: 'https://tiktok.com/@cafektm/video/7301', create_time: Math.floor(Date.parse(iso(4, 12)) / 1000), like_count: 900, comment_count: 50, share_count: 40, view_count: 20000 }] });
    if (path.startsWith('/video/query/')) return ok({ videos: [{ id: 'x', like_count: 77, comment_count: 7, share_count: 3, view_count: 1500 }] });
    return json(404, { error: { code: 'not_found', message: path } });
  }
  if (url.startsWith('https://api.openai.com/v1')) {
    if (url.endsWith('/models')) return json(200, { data: [] });
    const body = JSON.parse(String(init!.body));
    ideasPrompt = `${body.messages[0].content}\n${body.messages[1].content}`;
    const ideas = Array.from({ length: 4 }, (_, i) => ({ platform: i % 2 ? 'Instagram' : 'tiktok', format: 'reel', title: `Idea ${i + 1}`, hook: 'Watch this pour', caption: 'Our latte art, step by step. Price: [price]', hashtags: ['latteart', '#coffee', 'bad tag!'], best_time: 'Tuesday 12:00–15:00', why: 'Reels average 3x the score of photos' }));
    return json(200, { model: 'gpt-4o-mini', choices: [{ message: { content: JSON.stringify({ summary: 'Reels win.', themes: [{ title: 'Process videos', why: 'High comments', evidence: 'ig1 330 engagements' }], ideas, avoid: ['Text-only posts'] }) } }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
  }
  return realFetch(input, init);
});

const waitFor = async (fn: () => Promise<boolean>, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error('timeout');
};

let spy: ReturnType<typeof mock>;
beforeAll(async () => { spy = mock(); await registerAllJobs(); startWorkers(['social', 'analytics', 'notifications']); });
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });

const setup = async () => {
  const org = await registerOrg();
  const a = auth(org.token);
  await request(app).patch('/api/v1/organizations/current').set(a).send({ settings: { approvals: { socialPublish: false } } }).expect(200);
  await request(app).put('/api/v1/integrations/facebook').set(a).send({ credentials: { pageAccessToken: 'EAAPAGE-token-123456789012345' }, config: { pageId: '111' } }).expect(200);
  await request(app).put('/api/v1/integrations/instagram').set(a).send({ credentials: { accessToken: 'IGTOKEN-123456789012345678' }, config: { igUserId: '222' } }).expect(200);
  await request(app).put('/api/v1/integrations/linkedin').set(a).send({ credentials: { accessToken: 'AQX-linkedin-token-1234567890' }, config: { organizationId: '333' } }).expect(200);
  const ttConn = await request(app).put('/api/v1/integrations/tiktok').set(a).send({ credentials: { clientKey: 'awclientkey123', clientSecret: 'secret-abcdefgh', refreshToken: 'rft.original-refresh-token-0000' }, config: { username: '@CafeKTM' } });
  const orgId = (await request(app).get('/api/v1/auth/me').set(a)).body.data.organization.id as string;
  return { ...org, a, ttConn, orgId };
};

describe('TikTok', () => {
  it('connects, saves the rotated refresh token, and never returns secrets', async () => {
    const { ttConn, orgId } = await setup();
    expect(ttConn.status).toBe(200);
    expect(ttConn.body.data.test).toMatchObject({ ok: true });
    expect(ttConn.body.data.test.message).toContain('@cafektm');
    expect(JSON.stringify(ttConn.body)).not.toContain('rft.');
    const doc = await IntegrationModel.findOne({ organizationId: orgId, provider: 'tiktok' }).select('+credentials').lean();
    expect(doc!.accountKey).toBe('cafektm');
    expect(decryptJson<{ refreshToken: string }>(doc!.credentials!).refreshToken).toBe('rft.rotated-refresh-token-0001');
    expect(doc!.tokenExpiresAt).toBeTruthy();
  });

  it('validates TikTok media and publishes a photo and a video with an allowed privacy level', async () => {
    const { a } = await setup();
    const target = [{ provider: 'tiktok', accountKey: 'cafektm' }];
    const bad = await request(app).post('/api/v1/social/posts').set(a).send({ text: 'Hi', mediaUrl: 'https://cdn.cafe.test/a.png', targets: target });
    expect(bad.status).toBe(422);
    expect(JSON.stringify(bad.body)).toMatch(/PNG is not accepted/);

    for (const mediaUrl of ['https://cdn.cafe.test/photo.jpg', 'https://cdn.cafe.test/clip.mp4']) {
      const p = await request(app).post('/api/v1/social/posts').set(a).send({ text: 'Fresh pastries today\nCome by!', mediaUrl, targets: target });
      expect(p.status).toBe(201);
      await request(app).post(`/api/v1/social/posts/${p.body.data._id}/submit`).set(a).send({}).expect(200);
      await waitFor(async () => (await SocialPostModel.findById(p.body.data._id).lean())?.status === 'published');
      const post = await SocialPostModel.findById(p.body.data._id).lean();
      expect(post!.targets[0]!.url).toMatch(/^https:\/\/www\.tiktok\.com\/@cafektm\/(photo|video)\/73\d+$/);
    }
    const [photo, video] = tt.init.slice(-2);
    expect(photo.path).toBe('/post/publish/content/init/');
    expect(photo.body).toMatchObject({ media_type: 'PHOTO', post_mode: 'DIRECT_POST', post_info: { title: 'Fresh pastries today', privacy_level: 'FOLLOWER_OF_CREATOR' }, source_info: { source: 'PULL_FROM_URL', photo_images: ['https://cdn.cafe.test/photo.jpg'] } });
    expect(video.path).toBe('/post/publish/video/init/');
    expect(video.body.source_info).toEqual({ source: 'PULL_FROM_URL', video_url: 'https://cdn.cafe.test/clip.mp4' });
    // access token is cached between calls instead of refreshing every time
    const before = tt.refreshes;
    await syncMetrics();
    expect(tt.refreshes).toBe(before);
    const synced = await SocialPostModel.findOne({ 'targets.provider': 'tiktok', 'targets.metrics.likes': 77 }).lean();
    expect(synced!.targets[0]!.metrics).toMatchObject({ likes: 77, comments: 7, shares: 3, impressions: 1500 });
  });
});

describe('social insights', () => {
  it('collects own posts on all four platforms plus competitors and hashtags, and reports failures per source', async () => {
    const { a, orgId } = await setup();
    const s = await request(app).put('/api/v1/insights/settings').set(a).send({ hashtags: ['#KTMfood', 'ktmfood'], competitors: ['@RivalCafe', 'ghostaccount'] });
    expect(s.status).toBe(200);
    expect(s.body.data.hashtags).toEqual(['ktmfood']);
    expect(s.body.data.competitors).toEqual(['rivalcafe', 'ghostaccount']);

    const r = await refreshInsights(orgId);
    expect(r).toMatchObject({ accounts: 4 });
    expect((r as { errors: string[] }).errors).toEqual([expect.stringMatching(/@ghostaccount.*Invalid user id/)]);
    const count = (source: string, provider?: string) => InsightItemModel.countDocuments({ organizationId: orgId, source, ...(provider ? { provider } : {}) } as never);
    expect([await count('own', 'facebook'), await count('own', 'instagram'), await count('own', 'linkedin'), await count('own', 'tiktok')]).toEqual([2, 3, 2, 1]);
    expect(await count('competitor')).toBe(2);
    expect(await count('hashtag')).toBe(1);
    const li = await InsightItemModel.findOne({ organizationId: orgId, externalId: 'urn:li:share:1' }).lean();
    expect(li).toMatchObject({ likes: 25, comments: 4, shares: 3, views: 1200, score: 25 + 8 + 9 + 12 });
    // the integration that failed is not marked broken (the account itself is fine)
    expect((await IntegrationModel.findOne({ organizationId: orgId, provider: 'instagram' }).lean())!.status).toBe('connected');
    // re-running updates instead of duplicating
    await refreshInsights(orgId);
    expect(await count('own', 'instagram')).toBe(3);
  });

  it('ranks formats, times, hashtags and competitors, and filters the post explorer', async () => {
    const { a, orgId } = await setup();
    await request(app).put('/api/v1/insights/settings').set(a).send({ hashtags: ['ktmfood'], competitors: ['rivalcafe'] }).expect(200);
    await refreshInsights(orgId);
    const ov = (await request(app).get('/api/v1/insights/overview?days=60').set(a)).body.data;
    expect(ov.totals).toMatchObject({ ownPosts: 8, marketPosts: 3 });
    expect(ov.byFormat[0].format).toBe('video'); // TikTok video + FB video lead
    expect(ov.byFormat.find((f: { format: string }) => f.format === 'reel').avgScore).toBeGreaterThan(ov.byFormat.find((f: { format: string }) => f.format === 'image').avgScore);
    expect(ov.bestTimes.length).toBeGreaterThan(0);
    expect(ov.bestTimes[0]).toMatchObject({ from: expect.stringMatching(/^\d\d:00$/) });
    expect(ov.ownHashtags.map((h: { tag: string }) => h.tag)).toEqual(expect.arrayContaining(['#latteart', '#coffee']));
    expect(ov.marketHashtags[0].tag).toBe('#ktmfood');
    expect(ov.topMarket[0]).toMatchObject({ source: 'hashtag', likes: 5000 });
    expect(ov.competitors[0]).toMatchObject({ username: 'rivalcafe', followers: 10000, posts: 2, topFormat: 'carousel' });
    expect(ov.competitors[0].engagementRate).toBeCloseTo(((860 + 210) / 2 / 10000) * 100, 1);

    const q = async (qs: string) => (await request(app).get(`/api/v1/insights/items?${qs}`).set(a)).body;
    expect((await q('source=market')).meta.total).toBe(3);
    expect((await q('source=own&provider=instagram&mediaType=reel')).data.map((i: { externalId: string }) => i.externalId)).toEqual(['ig1', 'ig3']);
    expect((await q('hashtag=%23latteart')).meta.total).toBe(2);
    expect((await q('search=hiring')).data[0].externalId).toBe('urn:li:share:1');
    expect((await q('sort=recent&limit=1')).data[0].externalId).toBe('h1');
    expect((await q('sourceKey=@rivalcafe')).meta.total).toBe(2);
  });

  it('generates grounded AI content ideas, and refuses when there is no data', async () => {
    const empty = await registerOrg();
    await request(app).put('/api/v1/integrations/openai').set(auth(empty.token)).send({ credentials: { apiKey: 'sk-test-abcdefghijklmnop' }, config: {} }).expect(200);
    expect((await request(app).post('/api/v1/insights/ideas').set(auth(empty.token)).send({})).status).toBe(400);

    const { a, orgId } = await setup();
    await request(app).put('/api/v1/integrations/openai').set(a).send({ credentials: { apiKey: 'sk-test-abcdefghijklmnop' }, config: {} }).expect(200);
    await request(app).put('/api/v1/insights/settings').set(a).send({ competitors: ['rivalcafe'] }).expect(200);
    await refreshInsights(orgId);
    const r = await request(app).post('/api/v1/insights/ideas').set(a).send({ count: 4, focus: 'weekend brunch' });
    expect(r.status).toBe(201);
    expect(r.body.data.ideas).toHaveLength(4);
    expect(r.body.data.ideas[1]).toMatchObject({ platform: 'instagram', hashtags: ['#latteart', '#coffee', '#badtag'], bestTime: 'Tuesday 12:00–15:00' });
    expect(r.body.data.basedOn).toMatchObject({ ownPosts: 8, marketPosts: 2 });
    expect(ideasPrompt).toContain('Never copy or closely paraphrase');
    expect(ideasPrompt).toContain('weekend brunch');
    expect(ideasPrompt).toContain('@rivalcafe');
    expect(ideasPrompt).toContain('Latte art reel');
    const list = await request(app).get('/api/v1/insights/ideas').set(a);
    expect(list.body.data[0]._id).toBe(r.body.data._id);
  });

  it('lets viewers read insights but not change settings, refresh or generate', async () => {
    const { a } = await setup();
    const inv = await request(app).post('/api/v1/users/invitations').set(a).send({ email: `viewer${Date.now()}@test.dev`, role: 'viewer' });
    const token = new URL(inv.body.data.inviteLink).searchParams.get('token');
    const acc = await request(app).post('/api/v1/auth/accept-invitation').send({ token, password: PASSWORD, fullName: 'Viewer' });
    const v = auth(acc.body.data.accessToken);
    expect((await request(app).get('/api/v1/insights/overview').set(v)).status).toBe(200);
    expect((await request(app).put('/api/v1/insights/settings').set(v).send({ hashtags: ['x'] })).status).toBe(403);
    expect((await request(app).post('/api/v1/insights/refresh').set(v)).status).toBe(403);
    expect((await request(app).post('/api/v1/insights/ideas').set(v).send({})).status).toBe(403);
  });
});

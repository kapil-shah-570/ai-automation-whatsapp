import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { httpJson } from '../../common/utils/http';
import { env } from '../../config/env';
import { SocialApiError, type ClientCtx, type Metrics, type PublishInput, type PublishResult } from './social.types';
import { registerTikTokProvider, tiktok, TIKTOK_PHOTO, TIKTOK_VIDEO } from './tiktok.provider';

export const GRAPH = `https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION}`;
export const LINKEDIN = 'https://api.linkedin.com/rest';
export const LINKEDIN_VERSION = env.LINKEDIN_API_VERSION;
export const SOCIAL_PROVIDERS = ['facebook', 'instagram', 'linkedin', 'tiktok'] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];
export { SocialApiError } from './social.types';
export type { ClientCtx, Metrics, PublishInput, PublishResult } from './social.types';
const graphError = (status: number, data: { error?: { message?: string; code?: number; error_subcode?: number } } | undefined, label: string) => {
  const e = data?.error;
  const auth = status === 401 || e?.code === 190 || e?.code === 102;
  const retryable = status >= 500 || status === 429 || e?.code === 4 || e?.code === 17 || e?.code === 32 || e?.code === 2;
  return new SocialApiError(`${label}: ${e?.message ?? `HTTP ${status}`}`, retryable, auth);
};


// ---------------- Facebook Page ----------------
type FbCreds = { pageAccessToken: string };
type FbCfg = { pageId: string };
export const facebook = {
  async publish(c: FbCreds, cfg: FbCfg, p: PublishInput): Promise<PublishResult> {
    const params = new URLSearchParams({ access_token: c.pageAccessToken });
    let r;
    if (p.mediaUrl) {
      params.set('url', p.mediaUrl);
      params.set('caption', p.link ? `${p.text}\n\n${p.link}` : p.text);
      r = await httpJson(`${GRAPH}/${cfg.pageId}/photos`, { method: 'POST', body: params });
    } else {
      params.set('message', p.text);
      if (p.link) params.set('link', p.link);
      r = await httpJson(`${GRAPH}/${cfg.pageId}/feed`, { method: 'POST', body: params });
    }
    if (!r.ok) throw graphError(r.status, r.data, 'Facebook');
    const id = String(r.data.post_id ?? r.data.id);
    return { externalId: id, url: `https://www.facebook.com/${id}` };
  },
  async metrics(c: FbCreds, _cfg: FbCfg, externalId: string): Promise<Metrics> {
    const r = await httpJson(`${GRAPH}/${externalId}?fields=reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares&access_token=${encodeURIComponent(c.pageAccessToken)}`);
    if (!r.ok) throw graphError(r.status, r.data, 'Facebook');
    return { likes: r.data.reactions?.summary?.total_count ?? 0, comments: r.data.comments?.summary?.total_count ?? 0, shares: r.data.shares?.count ?? 0 };
  },
};

// ---------------- Instagram Business (Content Publishing API) ----------------
type IgCreds = { accessToken: string };
type IgCfg = { igUserId: string };
export const instagram = {
  async publish(c: IgCreds, cfg: IgCfg, p: PublishInput): Promise<PublishResult> {
    if (!p.mediaUrl) throw new SocialApiError('Instagram requires an image', false);
    const caption = p.link ? `${p.text}\n\n${p.link}` : p.text;
    const create = await httpJson(`${GRAPH}/${cfg.igUserId}/media`, { method: 'POST', body: new URLSearchParams({ image_url: p.mediaUrl, caption, access_token: c.accessToken }) });
    if (!create.ok) throw graphError(create.status, create.data, 'Instagram');
    const creationId = String(create.data.id);
    // Container processing is usually immediate for images; poll briefly.
    for (let i = 0; i < 5; i++) {
      const st = await httpJson(`${GRAPH}/${creationId}?fields=status_code&access_token=${encodeURIComponent(c.accessToken)}`);
      if (!st.ok) throw graphError(st.status, st.data, 'Instagram');
      if (st.data.status_code === 'FINISHED' || !st.data.status_code) break;
      if (st.data.status_code === 'ERROR' || st.data.status_code === 'EXPIRED') throw new SocialApiError(`Instagram could not process the image (${st.data.status_code})`, false);
      await new Promise((r) => setTimeout(r, 1500));
    }
    const pub = await httpJson(`${GRAPH}/${cfg.igUserId}/media_publish`, { method: 'POST', body: new URLSearchParams({ creation_id: creationId, access_token: c.accessToken }) });
    if (!pub.ok) throw graphError(pub.status, pub.data, 'Instagram');
    const id = String(pub.data.id);
    const link = await httpJson(`${GRAPH}/${id}?fields=permalink&access_token=${encodeURIComponent(c.accessToken)}`);
    return { externalId: id, url: link.ok ? link.data.permalink : undefined };
  },
  async metrics(c: IgCreds, _cfg: IgCfg, externalId: string): Promise<Metrics> {
    const r = await httpJson(`${GRAPH}/${externalId}?fields=like_count,comments_count&access_token=${encodeURIComponent(c.accessToken)}`);
    if (!r.ok) throw graphError(r.status, r.data, 'Instagram');
    return { likes: r.data.like_count ?? 0, comments: r.data.comments_count ?? 0 };
  },
};

// ---------------- LinkedIn Organization (Posts API) ----------------
type LiCreds = { accessToken: string };
type LiCfg = { organizationId: string };
const liHeaders = (token: string) => ({ Authorization: `Bearer ${token}`, 'LinkedIn-Version': LINKEDIN_VERSION, 'X-Restli-Protocol-Version': '2.0.0', 'Content-Type': 'application/json' });
const liError = (status: number, data: { message?: string } | undefined) => new SocialApiError(`LinkedIn: ${data?.message ?? `HTTP ${status}`}`, status >= 500 || status === 429, status === 401);
export const linkedin = {
  async publish(c: LiCreds, cfg: LiCfg, p: PublishInput): Promise<PublishResult> {
    if (p.mediaUrl) throw new SocialApiError('LinkedIn image posts are not supported yet; use a link instead', false);
    const body: Record<string, unknown> = {
      author: `urn:li:organization:${cfg.organizationId}`, commentary: p.text.replace(/([\\(){}[\]<>@|~_*#])/g, '\\$1'), visibility: 'PUBLIC',
      distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false,
      ...(p.link ? { content: { article: { source: p.link, title: p.link } } } : {}),
    };
    const r = await httpJson(`${LINKEDIN}/posts`, { method: 'POST', headers: liHeaders(c.accessToken), body: JSON.stringify(body) });
    if (!r.ok) throw liError(r.status, r.data);
    const id = r.headers.get('x-restli-id') ?? r.headers.get('x-linkedin-id') ?? '';
    if (!id) throw new SocialApiError('LinkedIn did not return a post id', false);
    return { externalId: id, url: `https://www.linkedin.com/feed/update/${id}` };
  },
  /** Likes, comments, shares and impressions from organization share statistics (Community Management API, r_organization_social). */
  async metrics(c: LiCreds, cfg: LiCfg, externalId: string): Promise<Metrics> {
    const stats = await linkedinShareStats(c, cfg, [externalId]);
    return stats.get(externalId) ?? {};
  },
};

/** Share statistics for up to 20 post URNs (urn:li:share:… or urn:li:ugcPost:…). */
export const linkedinShareStats = async (c: LiCreds, cfg: LiCfg, urns: string[]) => {
  const out = new Map<string, Metrics>();
  const shares = urns.filter((u) => u.startsWith('urn:li:share:'));
  const ugc = urns.filter((u) => u.startsWith('urn:li:ugcPost:'));
  const list = (xs: string[]) => `List(${xs.map(encodeURIComponent).join(',')})`;
  for (const [param, ids] of [['shares', shares], ['ugcPosts', ugc]] as const) {
    if (!ids.length) continue;
    const url = `${LINKEDIN}/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(`urn:li:organization:${cfg.organizationId}`)}&${param}=${list(ids.slice(0, 20))}`;
    const r = await httpJson(url, { headers: liHeaders(c.accessToken) });
    if (!r.ok) throw liError(r.status, r.data);
    for (const el of (r.data?.elements ?? []) as { share?: string; ugcPost?: string; totalShareStatistics?: { likeCount?: number; commentCount?: number; shareCount?: number; impressionCount?: number } }[]) {
      const id = el.share ?? el.ugcPost;
      const t = el.totalShareStatistics ?? {};
      if (id) out.set(id, { likes: t.likeCount ?? 0, comments: t.commentCount ?? 0, shares: t.shareCount ?? 0, impressions: t.impressionCount ?? 0 });
    }
  }
  return out;
};

type Client = { publish: (c: never, cfg: never, p: PublishInput, ctx?: ClientCtx) => Promise<PublishResult>; metrics: (c: never, cfg: never, id: string, ctx?: ClientCtx) => Promise<Metrics> };
export const SOCIAL_CLIENTS: Record<SocialProvider, Client> = { facebook, instagram, linkedin, tiktok };

/** Platform rules checked before scheduling, so problems surface to the user, not at publish time. */
export const validateForPlatform = (provider: SocialProvider, p: PublishInput): string[] => {
  const e: string[] = [];
  const tags = (p.text.match(/#\w+/g) ?? []).length;
  if (provider === 'instagram') {
    if (!p.mediaUrl) e.push('Instagram posts need an image URL (JPEG/PNG, publicly reachable over HTTPS)');
    if (p.text.length > 2200) e.push('Instagram captions are limited to 2,200 characters');
    if (tags > 30) e.push('Instagram allows at most 30 hashtags');
  }
  if (provider === 'facebook' && p.text.length > 63206) e.push('Facebook posts are limited to 63,206 characters');
  if (provider === 'linkedin') {
    if (p.text.length > 3000) e.push('LinkedIn posts are limited to 3,000 characters');
    if (p.mediaUrl) e.push('LinkedIn image posts are not supported yet; remove the image or use a link');
  }
  if (provider === 'tiktok') {
    if (!p.mediaUrl) e.push('TikTok posts need a video (.mp4/.mov/.webm) or photo (.jpg/.webp) link');
    else if (!/^https:\/\//i.test(p.mediaUrl) || !(TIKTOK_VIDEO.test(p.mediaUrl) || TIKTOK_PHOTO.test(p.mediaUrl))) e.push('TikTok media must be a public HTTPS .mp4, .mov, .webm, .jpg or .webp link (PNG is not accepted)');
    if (p.text.length > 2200) e.push('TikTok captions are limited to 2,200 characters');
  } else if (p.mediaUrl && !/^https:\/\/.+\.(jpe?g|png)(\?.*)?$/i.test(p.mediaUrl)) e.push('Image URL must be a public HTTPS .jpg/.jpeg/.png address');
  if (!p.text.trim() && !p.mediaUrl) e.push('Post text is empty');
  return e;
};

const expiry = async (token: string) => {
  const r = await httpJson(`${GRAPH}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(token)}`).catch(() => null);
  const exp = r?.ok ? Number(r.data?.data?.expires_at) : 0;
  return exp > 0 ? new Date(exp * 1000).toISOString() : undefined;
};

export const registerSocialProviders = () => {
  registerTikTokProvider();
  registerProvider({
    provider: 'facebook', label: 'Facebook Page', category: 'social', description: 'Publish posts to your Facebook Page.', multiAccount: true, accountKeyFrom: 'pageId',
    credentialsSchema: z.object({ pageAccessToken: z.string().min(20) }),
    configSchema: z.object({ pageId: z.string().regex(/^\d+$/, 'Numeric Page ID'), tokenExpiresAt: z.string().optional() }).passthrough(),
    fields: [{ key: 'pageId', label: 'Page ID', required: true, hint: 'Facebook Page → About → Page transparency, or Meta Business Suite → Settings' }, { key: 'pageAccessToken', label: 'Page access token', secret: true, required: true, hint: 'A long-lived Page token (see steps)' }],
    steps: [
      { text: 'Create a Meta app (type Business) at Meta for Developers.', url: 'https://developers.facebook.com/apps' },
      { text: 'Open Graph API Explorer, choose your app, add permissions pages_manage_posts and pages_read_engagement, then "Generate access token".', url: 'https://developers.facebook.com/tools/explorer' },
      { text: 'In the explorer, request me/accounts: copy your Page "id" and its "access_token".' },
      { text: 'Make the token long-lived with the Access Token Debugger ("Extend access token").', url: 'https://developers.facebook.com/tools/debug/accesstoken' },
    ],
    requirements: ['Meta app with pages_manage_posts and pages_read_engagement (App Review for production)', 'Long-lived Page access token for the Page'],
    docsUrl: 'https://developers.facebook.com/docs/pages-api/posts',
    test: async (c, cfg) => {
      const r = await httpJson(`${GRAPH}/${cfg.pageId}?fields=id,name&access_token=${encodeURIComponent(c.pageAccessToken)}`);
      if (!r.ok) return { ok: false, message: `Facebook: ${r.data?.error?.message ?? r.status}` };
      return { ok: true, message: `Connected to Page "${r.data.name}"`, details: { name: r.data.name, tokenExpiresAt: await expiry(c.pageAccessToken) } };
    },
  });
  registerProvider({
    provider: 'instagram', label: 'Instagram Business', category: 'social', description: 'Publish image posts to your Instagram business account.', multiAccount: true, accountKeyFrom: 'igUserId',
    credentialsSchema: z.object({ accessToken: z.string().min(20) }),
    configSchema: z.object({ igUserId: z.string().regex(/^\d+$/, 'Numeric Instagram user ID'), tokenExpiresAt: z.string().optional() }).passthrough(),
    fields: [{ key: 'igUserId', label: 'Instagram account ID', required: true, hint: 'A number (not your @username), see step 3' }, { key: 'accessToken', label: 'Access token', secret: true, required: true }],
    steps: [
      { text: 'Switch Instagram to a Professional (Business) account and link it to your Facebook Page.' },
      { text: 'In Graph API Explorer, choose your Meta app, add instagram_basic, instagram_content_publish and pages_show_list, then "Generate access token".', url: 'https://developers.facebook.com/tools/explorer' },
      { text: 'Request me/accounts?fields=instagram_business_account and copy the instagram_business_account "id".' },
      { text: 'Extend the token in the Access Token Debugger and paste both here.', url: 'https://developers.facebook.com/tools/debug/accesstoken' },
    ],
    requirements: ['Instagram professional account linked to a Facebook Page', 'Meta app with instagram_basic and instagram_content_publish', 'Images must be publicly reachable JPEG/PNG URLs'],
    docsUrl: 'https://developers.facebook.com/docs/instagram-platform/content-publishing',
    test: async (c, cfg) => {
      const r = await httpJson(`${GRAPH}/${cfg.igUserId}?fields=id,username&access_token=${encodeURIComponent(c.accessToken)}`);
      if (!r.ok) return { ok: false, message: `Instagram: ${r.data?.error?.message ?? r.status}` };
      return { ok: true, message: `Connected to @${r.data.username}`, details: { username: r.data.username, tokenExpiresAt: await expiry(c.accessToken) } };
    },
  });
  registerProvider({
    provider: 'linkedin', label: 'LinkedIn Page', category: 'social', description: 'Publish text and link posts to your LinkedIn company page.', multiAccount: true, accountKeyFrom: 'organizationId',
    credentialsSchema: z.object({ accessToken: z.string().min(20) }),
    configSchema: z.object({ organizationId: z.string().regex(/^\d+$/, 'Numeric organization ID'), tokenExpiresAt: z.string().optional() }).passthrough(),
    fields: [{ key: 'organizationId', label: 'Company page ID', required: true, hint: 'The number in your page admin URL: linkedin.com/company/<ID>/admin' }, { key: 'accessToken', label: 'Access token', secret: true, required: true, hint: 'Expires after 60 days: we remind you before it does' }, { key: 'tokenExpiresAt', label: 'Token expiry date', type: 'date', advanced: true, hint: 'Leave empty: we assume 60 days from today' }],
    steps: [
      { text: 'Create an app at LinkedIn Developers and link it to your company page.', url: 'https://www.linkedin.com/developers/apps' },
      { text: 'Products → request "Community Management API" (LinkedIn reviews this).' },
      { text: 'Auth → OAuth 2.0 tools → create a token with w_organization_social and r_organization_social.', url: 'https://www.linkedin.com/developers/tools/oauth' },
      { text: 'Paste the token and your company page ID here.' },
    ],
    requirements: ['LinkedIn app with the Community Management API (w_organization_social, r_organization_social)', 'Admin role on the organization page', 'OAuth access token (60-day lifetime)'],
    docsUrl: 'https://learn.microsoft.com/linkedin/marketing/community-management/shares/posts-api',
    test: async (c, cfg) => {
      const r = await httpJson(`${LINKEDIN}/organizations/${cfg.organizationId}`, { headers: liHeaders(c.accessToken) });
      if (!r.ok) return { ok: false, message: `LinkedIn: ${r.data?.message ?? r.status}` };
      // LinkedIn tokens live 60 days; assume that when no expiry date was entered so reconnect reminders still fire.
      return { ok: true, message: `Connected to ${r.data.localizedName ?? 'organization'}`, details: { name: r.data.localizedName, tokenExpiresAt: cfg.tokenExpiresAt || new Date(Date.now() + 60 * 86_400_000).toISOString() } };
    },
  });
};

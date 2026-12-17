import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { updateIntegrationCredentials } from '../integrations/integrations.service';
import { httpJson } from '../../common/utils/http';
import { decryptJson, encryptJson } from '../../common/utils/crypto';
import { redis } from '../../database/redis';
import { SocialApiError, type ClientCtx, type Metrics, type PublishInput, type PublishResult } from './social.types';

/**
 * TikTok through the official Content Posting API (direct post) and Display API (video list and stats).
 * Access tokens last 24 hours; the refresh token lasts a year and may be replaced on refresh, so a new one is saved.
 */
export const TIKTOK = 'https://open.tiktokapis.com/v2';
export type TtCreds = { clientKey: string; clientSecret: string; refreshToken: string };
export type TtCfg = { username: string; privacyLevel?: string; tokenExpiresAt?: string };
export const TIKTOK_VIDEO = /\.(mp4|mov|webm)(\?.*)?$/i;
export const TIKTOK_PHOTO = /\.(jpe?g|webp)(\?.*)?$/i;

type TtEnvelope<T> = { data?: T; error?: { code?: string; message?: string } };
const ttError = (status: number, e: { code?: string; message?: string } | undefined, fallback?: string) => {
  const code = e?.code ?? '';
  const auth = status === 401 || /access_token|scope_not_authorized|invalid_grant|token/.test(code);
  const retryable = status >= 500 || status === 429 || code === 'rate_limit_exceeded' || code === 'internal_error';
  return new SocialApiError(`TikTok: ${e?.message || fallback || code || `HTTP ${status}`}`, retryable, auth);
};

/** Returns a valid access token, refreshing (and caching for its lifetime) when needed. Persists a rotated refresh token. */
export const tiktokAccessToken = async (c: TtCreds, ctx?: ClientCtx) => {
  const cacheKey = ctx ? `tt-token:${ctx.orgId}:${ctx.accountKey}` : null;
  if (cacheKey) {
    const cached = await redis().get(cacheKey);
    if (cached) { try { return decryptJson<{ accessToken: string }>(cached).accessToken; } catch { /* re-key or corrupt: refresh */ } }
  }
  const r = await httpJson(`${TIKTOK}/oauth/token/`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: c.clientKey, client_secret: c.clientSecret, grant_type: 'refresh_token', refresh_token: c.refreshToken }),
  });
  if (!r.ok || !r.data?.access_token) {
    const code = r.data?.error ?? r.data?.error_code;
    throw new SocialApiError(`TikTok: ${r.data?.error_description ?? code ?? `HTTP ${r.status}`}`, r.status >= 500 || r.status === 429, r.status === 400 || r.status === 401 || code === 'invalid_grant');
  }
  const accessToken = String(r.data.access_token);
  if (r.data.refresh_token && r.data.refresh_token !== c.refreshToken) {
    c.refreshToken = String(r.data.refresh_token); // also persisted by connect/test, which save the credentials object afterwards
    if (ctx) await updateIntegrationCredentials(ctx.orgId, 'tiktok', ctx.accountKey, { refreshToken: c.refreshToken });
  }
  if (cacheKey) await redis().set(cacheKey, encryptJson({ accessToken }), 'EX', Math.max(60, Number(r.data.expires_in ?? 86400) - 300));
  return accessToken;
};

const ttCall = async <T>(token: string, path: string, body?: unknown, method: 'GET' | 'POST' = 'POST') => {
  const r = await httpJson<TtEnvelope<T>>(`${TIKTOK}${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' }, ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}) });
  if (!r.ok || (r.data?.error?.code && r.data.error.code !== 'ok')) throw ttError(r.status, r.data?.error);
  return (r.data?.data ?? {}) as T;
};

const pause = (ms: number) => new Promise((res) => setTimeout(res, ms));
const PRIVACY = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'];

export const tiktok = {
  async publish(c: TtCreds, cfg: TtCfg, p: PublishInput, ctx?: ClientCtx): Promise<PublishResult> {
    if (!p.mediaUrl) throw new SocialApiError('TikTok posts need a video (.mp4/.mov) or photo (.jpg/.webp) link', false);
    const token = await tiktokAccessToken(c, ctx);
    // TikTok requires choosing one of the privacy levels the creator currently allows (unaudited apps: SELF_ONLY).
    const info = await ttCall<{ privacy_level_options?: string[]; max_video_post_duration_sec?: number }>(token, '/post/publish/creator_info/query/');
    const allowed = info.privacy_level_options ?? [];
    const privacy = cfg.privacyLevel && allowed.includes(cfg.privacyLevel) ? cfg.privacyLevel : allowed.includes('PUBLIC_TO_EVERYONE') ? 'PUBLIC_TO_EVERYONE' : allowed[0] ?? 'SELF_ONLY';
    const text = p.link ? `${p.text}\n\n${p.link}` : p.text;
    const video = TIKTOK_VIDEO.test(p.mediaUrl);
    const init = video
      ? await ttCall<{ publish_id: string }>(token, '/post/publish/video/init/', { post_info: { title: text.slice(0, 2200), privacy_level: privacy, disable_comment: false, disable_duet: false, disable_stitch: false }, source_info: { source: 'PULL_FROM_URL', video_url: p.mediaUrl } })
      : await ttCall<{ publish_id: string }>(token, '/post/publish/content/init/', { post_info: { title: text.split('\n')[0]!.slice(0, 90), description: text.slice(0, 4000), privacy_level: privacy, disable_comment: false, auto_add_music: true }, source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: [p.mediaUrl] }, post_mode: 'DIRECT_POST', media_type: 'PHOTO' });
    const publishId = init.publish_id;
    // TikTok downloads and processes the media asynchronously; wait briefly for the public post id.
    for (let i = 0; i < 8; i++) {
      const st = await ttCall<{ status?: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] }>(token, '/post/publish/status/fetch/', { publish_id: publishId });
      if (st.status === 'PUBLISH_COMPLETE') {
        const id = st.publicaly_available_post_id?.[0];
        return id ? { externalId: String(id), url: `https://www.tiktok.com/@${cfg.username.replace(/^@/, '')}/${video ? 'video' : 'photo'}/${id}` } : { externalId: publishId };
      }
      if (st.status === 'FAILED') throw new SocialApiError(`TikTok could not publish: ${st.fail_reason ?? 'unknown reason'}`, false);
      await pause(2000);
    }
    return { externalId: publishId }; // still processing; it appears on the profile when TikTok finishes
  },
  async metrics(c: TtCreds, _cfg: TtCfg, externalId: string, ctx?: ClientCtx): Promise<Metrics> {
    if (!/^\d+$/.test(externalId)) return {}; // a publish id: the public post id is not known yet
    const token = await tiktokAccessToken(c, ctx);
    const d = await ttCall<{ videos?: { like_count?: number; comment_count?: number; share_count?: number; view_count?: number }[] }>(token, '/video/query/?fields=id,like_count,comment_count,share_count,view_count', { filters: { video_ids: [externalId] } });
    const v = d.videos?.[0];
    return v ? { likes: v.like_count ?? 0, comments: v.comment_count ?? 0, shares: v.share_count ?? 0, impressions: v.view_count ?? 0 } : {};
  },
  /** The account's latest videos with their stats (for content insights). */
  async recent(c: TtCreds, _cfg: TtCfg, ctx?: ClientCtx, max = 20) {
    const token = await tiktokAccessToken(c, ctx);
    const d = await ttCall<{ videos?: { id: string; title?: string; video_description?: string; share_url?: string; create_time?: number; duration?: number; like_count?: number; comment_count?: number; share_count?: number; view_count?: number }[] }>(token, '/video/list/?fields=id,title,video_description,share_url,create_time,duration,like_count,comment_count,share_count,view_count', { max_count: Math.min(20, max) });
    return d.videos ?? [];
  },
};

export const registerTikTokProvider = () => registerProvider({
  provider: 'tiktok', label: 'TikTok', category: 'social', description: 'Post videos and photo posts to your TikTok account and track their views and likes.', multiAccount: true, accountKeyFrom: 'username',
  credentialsSchema: z.object({ clientKey: z.string().min(8), clientSecret: z.string().min(8), refreshToken: z.string().min(20) }),
  configSchema: z.object({ username: z.string().trim().min(2).max(60).transform((u) => u.replace(/^@/, '').toLowerCase()), privacyLevel: z.enum(PRIVACY as [string, ...string[]]).optional().or(z.literal('')), tokenExpiresAt: z.string().optional() }).passthrough(),
  fields: [
    { key: 'username', label: 'TikTok username', required: true, placeholder: '@yourbusiness' },
    { key: 'clientKey', label: 'Client key', secret: true, required: true, hint: 'From your app on TikTok for Developers' },
    { key: 'clientSecret', label: 'Client secret', secret: true, required: true },
    { key: 'refreshToken', label: 'Refresh token', secret: true, required: true, hint: 'Valid for a year. We renew the short-lived access token automatically.' },
    { key: 'privacyLevel', label: 'Who can see new posts', type: 'select', advanced: true, options: [
      { value: 'PUBLIC_TO_EVERYONE', label: 'Everyone (needs an audited app)' }, { value: 'FOLLOWER_OF_CREATOR', label: 'Followers' }, { value: 'MUTUAL_FOLLOW_FRIENDS', label: 'Friends' }, { value: 'SELF_ONLY', label: 'Only me (works before the app is audited)' },
    ] },
  ],
  steps: [
    { text: 'Create an app at TikTok for Developers and add the products "Login Kit" and "Content Posting API" (turn on Direct Post).', url: 'https://developers.tiktok.com/apps' },
    { text: 'Add the scopes user.info.basic, video.publish, video.list (and user.info.stats).' },
    { text: 'Under Content Posting API → "URL properties", verify the website or domain where your videos and photos are stored; TikTok only pulls media from verified domains.' },
    { text: 'Sign in once with your TikTok business account through Login Kit (or the sandbox) to get a refresh token, then paste the client key, client secret and refresh token here.', url: 'https://developers.tiktok.com/doc/oauth-user-access-token-management' },
    { text: 'Until TikTok audits your app, posts can only be private ("Only me"). Submit the app for review to post publicly.' },
  ],
  requirements: ['TikTok developer app with Content Posting API (Direct Post) and scopes user.info.basic, video.publish, video.list', 'Verified domain for media URLs (PULL_FROM_URL)', 'Refresh token from a one-time Login Kit sign-in', 'App audit by TikTok for public posts'],
  docsUrl: 'https://developers.tiktok.com/doc/content-posting-api-get-started',
  test: async (c, cfg) => {
    const creds = c as TtCreds;
    let token: string;
    try { token = await tiktokAccessToken(creds); } catch (e) { return { ok: false, message: (e as Error).message }; }
    const r = await httpJson(`${TIKTOK}/user/info/?fields=open_id,display_name,username`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok || (r.data?.error?.code && r.data.error.code !== 'ok')) return { ok: false, message: `TikTok: ${r.data?.error?.message ?? r.status}` };
    const u = r.data?.data?.user ?? {};
    // The refresh token itself expires after 365 days: remind before then.
    return { ok: true, message: `Connected to @${u.username ?? (cfg as TtCfg).username}${u.display_name ? ` (${u.display_name})` : ''}`, details: { name: u.display_name, username: u.username, openId: u.open_id, tokenExpiresAt: new Date(Date.now() + 360 * 86_400_000).toISOString() } };
  },
});

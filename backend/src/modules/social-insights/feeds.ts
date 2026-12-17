import { httpJson } from '../../common/utils/http';
import { GRAPH, LINKEDIN, LINKEDIN_VERSION, linkedinShareStats } from '../social/social.providers';
import { SocialApiError, type ClientCtx } from '../social/social.types';
import { tiktok, type TtCfg, type TtCreds } from '../social/tiktok.provider';

/**
 * Reads recent posts and their engagement from each platform's official API, normalised to one shape.
 * Market data (other accounts, hashtags) is available only from Instagram (Business Discovery and Hashtag Search);
 * Facebook, LinkedIn and TikTok do not offer it to business apps.
 */
export type MediaType = 'image' | 'video' | 'reel' | 'carousel' | 'text' | 'link';
export interface FeedItem {
  externalId: string; url?: string; text?: string; mediaType: MediaType; postedAt: Date;
  likes: number; comments: number; shares: number; views?: number; author?: string; followers?: number;
}

const enc = encodeURIComponent;
const graphGet = async (path: string, token: string, label: string) => {
  const r = await httpJson(`${GRAPH}/${path}${path.includes('?') ? '&' : '?'}access_token=${enc(token)}`);
  if (!r.ok) {
    const e = r.data?.error ?? {};
    throw new SocialApiError(`${label}: ${e.error_user_msg ?? e.message ?? `HTTP ${r.status}`}`, r.status >= 500 || r.status === 429 || e.code === 4 || e.code === 17 || e.code === 32, r.status === 401 || e.code === 190);
  }
  return r.data;
};

const igType = (m: { media_type?: string; media_product_type?: string }): MediaType =>
  m.media_product_type === 'REELS' ? 'reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : m.media_type === 'VIDEO' ? 'video' : 'image';
type IgMedia = { id: string; caption?: string; media_type?: string; media_product_type?: string; permalink?: string; timestamp?: string; like_count?: number; comments_count?: number };
const fromIg = (m: IgMedia, author?: string, followers?: number): FeedItem => ({
  externalId: m.id, url: m.permalink, text: m.caption, mediaType: igType(m), postedAt: new Date(m.timestamp ?? Date.now()),
  likes: m.like_count ?? 0, comments: m.comments_count ?? 0, shares: 0, author, followers,
});
const IG_FIELDS = 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count';

export const feeds = {
  async facebook(c: { pageAccessToken: string }, cfg: { pageId: string }): Promise<FeedItem[]> {
    const d = await graphGet(`${cfg.pageId}/posts?fields=id,message,created_time,permalink_url,status_type,attachments.limit(1){media_type},reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares&limit=50`, c.pageAccessToken, 'Facebook');
    return ((d.data ?? []) as { id: string; message?: string; created_time?: string; permalink_url?: string; status_type?: string; attachments?: { data?: { media_type?: string }[] }; reactions?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } }; shares?: { count?: number } }[]).map((p) => {
      const t = p.attachments?.data?.[0]?.media_type ?? '';
      return {
        externalId: p.id, url: p.permalink_url, text: p.message, postedAt: new Date(p.created_time ?? Date.now()),
        mediaType: t === 'video' ? 'video' : t === 'album' ? 'carousel' : t === 'photo' ? 'image' : t === 'link' || p.status_type === 'shared_story' ? 'link' : 'text',
        likes: p.reactions?.summary?.total_count ?? 0, comments: p.comments?.summary?.total_count ?? 0, shares: p.shares?.count ?? 0,
      };
    });
  },

  async instagram(c: { accessToken: string }, cfg: { igUserId: string }): Promise<FeedItem[]> {
    const d = await graphGet(`${cfg.igUserId}/media?fields=${IG_FIELDS}&limit=50`, c.accessToken, 'Instagram');
    return ((d.data ?? []) as IgMedia[]).map((m) => fromIg(m));
  },

  /** Another business or creator account's public posts (Instagram Business Discovery). */
  async instagramAccount(c: { accessToken: string }, cfg: { igUserId: string }, username: string): Promise<FeedItem[]> {
    const u = username.replace(/^@/, '').trim();
    if (!/^[A-Za-z0-9._]{1,30}$/.test(u)) throw new SocialApiError(`"${username}" is not a valid Instagram username`, false);
    const d = await graphGet(`${cfg.igUserId}?fields=business_discovery.username(${u}){username,followers_count,media.limit(25){${IG_FIELDS}}}`, c.accessToken, `Instagram @${u}`);
    const bd = d.business_discovery ?? {};
    return ((bd.media?.data ?? []) as IgMedia[]).map((m) => fromIg(m, bd.username ?? u, bd.followers_count));
  },

  /** Most popular recent posts for a hashtag (Instagram Hashtag Search; max 30 different hashtags per 7 days). */
  async instagramHashtag(c: { accessToken: string }, cfg: { igUserId: string }, tag: string): Promise<FeedItem[]> {
    const t = tag.replace(/^#/, '').trim().toLowerCase();
    if (!/^[\p{L}\p{N}_]{1,100}$/u.test(t)) throw new SocialApiError(`"${tag}" is not a valid hashtag`, false);
    const s = await graphGet(`ig_hashtag_search?user_id=${cfg.igUserId}&q=${enc(t)}`, c.accessToken, `Instagram #${t}`);
    const id = s.data?.[0]?.id;
    if (!id) return [];
    const d = await graphGet(`${id}/top_media?user_id=${cfg.igUserId}&fields=id,caption,media_type,permalink,timestamp,like_count,comments_count&limit=50`, c.accessToken, `Instagram #${t}`);
    return ((d.data ?? []) as IgMedia[]).map((m) => fromIg(m));
  },

  async linkedin(c: { accessToken: string }, cfg: { organizationId: string }): Promise<FeedItem[]> {
    const headers = { Authorization: `Bearer ${c.accessToken}`, 'LinkedIn-Version': LINKEDIN_VERSION, 'X-Restli-Protocol-Version': '2.0.0' };
    const r = await httpJson(`${LINKEDIN}/posts?author=${enc(`urn:li:organization:${cfg.organizationId}`)}&q=author&count=50&sortBy=LAST_MODIFIED`, { headers });
    if (!r.ok) throw new SocialApiError(`LinkedIn: ${r.data?.message ?? `HTTP ${r.status}`}`, r.status >= 500 || r.status === 429, r.status === 401);
    const posts = (r.data?.elements ?? []) as { id: string; commentary?: string; publishedAt?: number; createdAt?: number; content?: { media?: { id?: string }; article?: unknown; multiImage?: unknown } }[];
    const stats = new Map<string, { likes?: number; comments?: number; shares?: number; impressions?: number }>();
    for (let i = 0; i < posts.length; i += 20) {
      try { for (const [k, v] of await linkedinShareStats(c, cfg, posts.slice(i, i + 20).map((p) => p.id))) stats.set(k, v); } catch { /* analytics scope missing: posts still listed */ }
    }
    return posts.map((p) => {
      const s = stats.get(p.id) ?? {};
      const media = p.content?.media?.id ?? '';
      return {
        externalId: p.id, url: `https://www.linkedin.com/feed/update/${p.id}`, text: p.commentary, postedAt: new Date(p.publishedAt ?? p.createdAt ?? Date.now()),
        mediaType: p.content?.multiImage ? 'carousel' : media.includes(':video:') ? 'video' : media ? 'image' : p.content?.article ? 'link' : 'text',
        likes: s.likes ?? 0, comments: s.comments ?? 0, shares: s.shares ?? 0, views: s.impressions,
      };
    });
  },

  async tiktok(c: TtCreds, cfg: TtCfg, ctx: ClientCtx): Promise<FeedItem[]> {
    const videos = await tiktok.recent(c, cfg, ctx, 20);
    return videos.map((v) => ({
      externalId: String(v.id), url: v.share_url, text: v.video_description || v.title, mediaType: 'video' as const, postedAt: new Date((v.create_time ?? Date.now() / 1000) * 1000),
      likes: v.like_count ?? 0, comments: v.comment_count ?? 0, shares: v.share_count ?? 0, views: v.view_count,
    }));
  },
};

/** One engagement number to rank posts across platforms: comments and shares signal more interest than a like. */
export const engagementScore = (i: Pick<FeedItem, 'likes' | 'comments' | 'shares' | 'views'>) =>
  i.likes + 2 * i.comments + 3 * i.shares + Math.round((i.views ?? 0) / 100);

export const hashtagsOf = (text?: string) => [...new Set((text?.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.toLowerCase()))].slice(0, 30);

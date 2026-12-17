export type Platform = 'facebook' | 'instagram' | 'linkedin' | 'tiktok';
export interface InsightPost { externalId: string; provider: Platform; source: 'own' | 'competitor' | 'hashtag'; sourceKey: string; author?: string; url?: string; text?: string; mediaType?: string; postedAt: string; likes: number; comments: number; shares: number; views?: number; score: number }
export interface Overview {
  days: number; timezone: string; lastRefreshedAt: string | null; lastErrors: string[];
  totals: { ownPosts: number; marketPosts: number; avgOwnScore: number; avgMarketScore: number; ownPostsPerWeek: number };
  byPlatform: { provider: Platform; posts: number; avgScore: number; likes: number; comments: number; shares: number; views: number }[];
  bestTimes: { weekday: string; from: string; to: string; posts: number; avgScore: number }[];
  byWeekday: { weekday: string; posts: number; avgScore: number }[];
  byFormat: { format: string; posts: number; avgScore: number }[];
  marketFormats: { format: string; posts: number; avgScore: number }[];
  captionLength: { length: string; posts: number; avgScore: number }[];
  topOwn: InsightPost[]; topMarket: InsightPost[];
  ownHashtags: { tag: string; posts: number; avgScore: number }[]; marketHashtags: { tag: string; posts: number; avgScore: number }[];
  competitors: { username: string; posts: number; followers: number | null; avgLikes: number; avgComments: number; engagementRate: number | null; topFormat: string | null; postsPerWeek: number }[];
  coverage: string;
}
export interface InsightSettings { hashtags: string[]; competitors: string[]; lastRefreshedAt: string | null; lastErrors: string[]; accounts: { provider: string; accountKey: string; status: string }[]; limits: { hashtags: number; competitors: number } }
export interface IdeaReport {
  _id: string; createdAt: string; createdBy?: { fullName: string } | null; summary: string; request?: { focus?: string };
  themes: { title: string; why: string; evidence: string }[];
  ideas: { platform: Platform; format: string; title: string; hook: string; caption: string; hashtags: string[]; bestTime: string; why: string }[];
  avoid: string[]; basedOn: { ownPosts: number; marketPosts: number; days: number };
}
export const PLATFORM_NAMES: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', tiktok: 'TikTok' };
export const FORMAT_NAMES: Record<string, string> = { image: 'Photo', video: 'Video', reel: 'Reel', carousel: 'Carousel', text: 'Text only', link: 'Link' };

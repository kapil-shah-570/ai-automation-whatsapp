import type { Option } from '../_components/filter-menu';
import { BLANK } from './types';

/** Labels and choices used by the results table, filters and sort. */
export const SOCIAL_LABEL: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', twitter: 'X', youtube: 'YouTube', tiktok: 'TikTok', whatsapp: 'WhatsApp' };
export const HAS_OPTIONS: Option[] = [
  { value: 'email', label: 'Has email' }, { value: 'phone', label: 'Has phone' }, { value: 'website', label: 'Has website' }, { value: 'social', label: 'Has social pages' },
  { value: 'email_or_phone', label: 'Has phone or email' }, { value: 'no_email', label: 'No email' }, { value: 'no_phone', label: 'No phone' }, { value: 'no_website', label: 'No website' },
];
export const SORT_OPTIONS = [
  ['oldest', 'Order found'], ['newest', 'Newest first'], ['name', 'Name A → Z'], ['-name', 'Name Z → A'], ['rating', 'Best rated'], ['reviews', 'Most reviews'], ['city', 'City'], ['category', 'Category'],
] as const;
export const FILTER_KEYS = ['search', 'categories', 'cities', 'has', 'status', 'sources', 'minRating', 'minReviews', 'amenities', 'hiring', 'maxPrice'] as const;
/** One-click filters shown first; the column filters sit under "More filters". */
export const QUICK: { label: string; key: 'has' | 'status' | 'hiring'; value: string }[] = [
  { label: 'Hiring now', key: 'hiring', value: 'hiring' }, { label: 'Hires internationally', key: 'hiring', value: 'international' },
  { label: 'With email', key: 'has', value: 'email' }, { label: 'With phone', key: 'has', value: 'phone' }, { label: 'With phone or email', key: 'has', value: 'email_or_phone' },
  { label: 'With website', key: 'has', value: 'website' }, { label: 'With social pages', key: 'has', value: 'social' }, { label: 'Not added yet', key: 'status', value: 'new' },
];
export const host = (u?: string) => { try { return u ? new URL(u).hostname.replace(/^www\./, '') : ''; } catch { return u ?? ''; } };
export const blankLabel = (v: string) => (v === BLANK ? '(blank)' : v);


export type QuickFilter = (typeof QUICK)[number];
export type FilterKey = (typeof FILTER_KEYS)[number];

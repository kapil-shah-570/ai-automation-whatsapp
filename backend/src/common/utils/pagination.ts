import { z } from 'zod';
import type { PageMeta } from '../responses';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(20),
  sort: z.string().optional(),
  search: z.string().trim().max(200).optional(),
});
export type PaginationQuery = z.infer<typeof paginationSchema>;

export const toSkip = (q: { page: number; limit: number }) => (q.page - 1) * q.limit;
export const pageMeta = (q: { page: number; limit: number }, total: number): PageMeta => ({
  page: q.page,
  limit: q.limit,
  total,
  pages: Math.max(1, Math.ceil(total / q.limit)),
});

/** "-createdAt,name" -> { createdAt: -1, name: 1 } restricted to an allow-list */
export const parseSort = (sort: string | undefined, allowed: string[], fallback: Record<string, 1 | -1> = { createdAt: -1 }) => {
  if (!sort) return fallback;
  const out: Record<string, 1 | -1> = {};
  for (const part of sort.split(',')) {
    const desc = part.startsWith('-');
    const key = desc ? part.slice(1) : part;
    if (allowed.includes(key)) out[key] = desc ? -1 : 1;
  }
  return Object.keys(out).length ? out : fallback;
};

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

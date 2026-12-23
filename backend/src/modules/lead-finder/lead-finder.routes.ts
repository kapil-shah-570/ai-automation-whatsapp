import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { rateLimit } from '../../middleware/rate-limit';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { audit } from '../audit-logs/audit-logs.service';
import { LEAD_SOURCES } from './lead.model';
import * as svc from './lead-finder.service';
import { AMENITY_KEYS } from './insights';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idParam = z.object({ id: oid });
/** A query-string value that may come once (string) or many times (array). */
const many = <T extends z.ZodType>(item: T) => z.preprocess((x) => (x === undefined || x === '' ? undefined : Array.isArray(x) ? x : String(x).split(',').filter(Boolean)), z.array(item).max(300).optional());
const scope = { scope: z.enum(['mine', 'all']).optional(), userId: oid.optional() };
const leadQuery = z.object({
  ...scope,
  searchId: oid.optional(),
  search: z.string().max(100).optional(),
  categories: z.preprocess((x) => (x === undefined || x === '' ? undefined : Array.isArray(x) ? x : [x]), z.array(z.string().max(200)).max(300).optional()),
  cities: z.preprocess((x) => (x === undefined || x === '' ? undefined : Array.isArray(x) ? x : [x]), z.array(z.string().max(200)).max(300).optional()),
  has: many(z.enum(svc.HAS_OPTIONS)),
  status: many(z.enum(['new', 'imported', 'duplicate', 'skipped'])),
  sources: many(z.enum(LEAD_SOURCES)),
  minRating: z.coerce.number().min(0).max(5).optional(),
  minReviews: z.coerce.number().int().min(0).optional(),
  sort: z.enum(svc.SORTS).optional(),
  amenities: many(z.enum(AMENITY_KEYS as [string, ...string[]])),
  hiring: many(z.enum(svc.HIRING_FILTERS)),
  maxPrice: z.coerce.number().int().min(0).max(4).optional(),
});
const exportQuery = leadQuery.extend({
  format: z.enum(['csv', 'xlsx']).default('xlsx'),
  columns: many(z.string().max(30)),
  ids: many(oid),
});
const fileName = (base: string, ext: string) => `${base.replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').slice(0, 80) || 'leads'}.${ext}`;

export const leadFinderRouter = Router();
leadFinderRouter.use(authenticate, authorize('imports:manage'));

leadFinderRouter.get('/sources', h(async (req, res) => ok(res, await svc.availableSources(req.auth!.orgId))));

leadFinderRouter.post('/searches', rateLimit({ windowSec: 3600, max: 30, prefix: 'lead-search', key: (r) => r.auth!.orgId }), validate({
  body: z.object({
    keyword: z.string().trim().min(2).max(120),
    location: z.string().trim().min(2).max(200),
    radiusKm: z.coerce.number().min(0.5).max(50).default(5),
    source: z.enum(LEAD_SOURCES).default('osm'),
    maxResults: z.coerce.number().int().min(5).max(200).default(60),
    enrich: z.boolean().default(true),
    checkHiring: z.boolean().default(true),
    details: z.boolean().default(true),
    checkJobs: z.boolean().default(false),
  }),
}), h(async (req, res) => {
  const s = await svc.createSearch(req.auth!.orgId, req.auth!.userId, req.body);
  await audit(req, 'lead_search.created', 'lead_search', String(s._id), { keyword: s.keyword, location: s.location, source: s.source });
  created(res, s);
}));
leadFinderRouter.get('/searches', validate({ query: paginationSchema.extend(scope) }), h(async (req, res) => {
  const r = await svc.listSearches(req.auth!, req.vquery);
  ok(res, r.items, r.meta);
}));
leadFinderRouter.get('/searches/:id', validate({ params: idParam }), h(async (req, res) => ok(res, await svc.getSearch(req.auth!, req.params.id as string))));
leadFinderRouter.delete('/searches/:id', validate({ params: idParam }), h(async (req, res) => {
  await svc.deleteSearch(req.auth!, req.params.id as string);
  await audit(req, 'lead_search.deleted', 'lead_search', req.params.id as string);
  ok(res, { deleted: true });
}));

// Leads: one search (searchId) or all of your searches at once, filtered like a spreadsheet.
leadFinderRouter.get('/leads', validate({ query: paginationSchema.extend(leadQuery.shape) }), h(async (req, res) => {
  const r = await svc.listLeads(req.auth!, req.vquery);
  ok(res, r.items, r.meta);
}));
leadFinderRouter.get('/leads/facets', validate({ query: leadQuery }), h(async (req, res) => ok(res, await svc.leadFacets(req.auth!, req.vquery))));
leadFinderRouter.post('/leads/import', validate({
  body: z.object({ query: leadQuery.optional(), ids: z.array(oid).max(5000).optional(), tags: z.array(z.string().max(40)).max(10).optional() }),
}), h(async (req, res) => {
  const r = await svc.importLeads(req.auth!, req.body);
  await audit(req, 'leads.imported', 'lead_search', req.body.query?.searchId, r);
  ok(res, r);
}));
leadFinderRouter.get('/leads/export', validate({ query: exportQuery }), h(async (req, res) => {
  const q = req.vquery;
  const d = await svc.exportLeadRows(req.auth!, q);
  const s = q.searchId ? await svc.getSearch(req.auth!, q.searchId) : null;
  const base = s ? `leads-${s.keyword}-${s.location}` : `leads-${new Date().toISOString().slice(0, 10)}`;
  await audit(req, 'leads.exported', 'lead_search', q.searchId, { format: q.format, rows: d.rows.length });
  if (q.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName(base, 'csv')}"`);
    res.send(svc.leadsCsv(d));
    return;
  }
  const filters = Object.entries(q).filter(([k, x]) => !['format', 'columns', 'ids', 'searchId', 'page', 'limit'].includes(k) && x !== undefined && (!Array.isArray(x) || x.length))
    .map(([k, x]) => `${k}: ${Array.isArray(x) ? x.join(', ') : String(x)}`).join('; ');
  const buf = await svc.leadsXlsx(d, [
    ['Search', s ? `${s.keyword} near ${s.location}` : 'All searches'],
    ['Filters', filters || 'none'],
    ...(q.ids?.length ? [['Selection', `${q.ids.length} selected rows`] as [string, string]] : []),
  ]);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName(base, 'xlsx')}"`);
  res.send(buf);
}));

// Older per-search URLs, kept working.
const legacy = z.object({ has: z.enum(svc.HAS_OPTIONS).optional(), status: z.enum(['new', 'imported', 'duplicate', 'skipped']).optional(), search: z.string().max(100).optional() });
const fromLegacy = (id: string, f: z.infer<typeof legacy> = {}) => ({ searchId: id, search: f.search, has: f.has ? [f.has] : undefined, status: f.status ? [f.status] : undefined });
leadFinderRouter.get('/searches/:id/leads', validate({ params: idParam, query: paginationSchema.extend(legacy.shape) }), h(async (req, res) => {
  const r = await svc.listLeads(req.auth!, { ...req.vquery, ...fromLegacy(req.params.id as string, req.vquery) });
  ok(res, r.items, r.meta);
}));
leadFinderRouter.post('/searches/:id/import', validate({
  params: idParam,
  body: z.object({ ids: z.array(oid).max(5000).optional(), filter: legacy.optional(), tags: z.array(z.string().max(40)).max(10).optional() }),
}), h(async (req, res) => {
  const r = await svc.importLeads(req.auth!, { query: fromLegacy(req.params.id as string, req.body.filter), ids: req.body.ids, tags: req.body.tags });
  await audit(req, 'lead_search.imported', 'lead_search', req.params.id as string, r);
  ok(res, r);
}));
leadFinderRouter.get('/searches/:id/export', validate({ params: idParam, query: legacy }), h(async (req, res) => {
  const d = await svc.exportLeadRows(req.auth!, fromLegacy(req.params.id as string, req.vquery));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="leads-${req.params.id}.csv"`);
  res.send(svc.leadsCsv(d));
}));

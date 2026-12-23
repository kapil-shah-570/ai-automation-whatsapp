import { csvCell } from '../customers/customers.export';
import { Types } from 'mongoose';
import { LeadModel, LeadSearchModel, type LeadSource } from './lead.model';
import { osmSource } from './sources/osm';
import { googlePlacesSource } from './sources/google-places';
import { searchGoogleJobs, serpApiSource } from './sources/serpapi';
import { AMENITY_LABEL, AMENITIES, sameCompany, type Hiring } from './insights';
import { LeadSourceError, type FoundLead, type LeadSourceAdapter } from './sources/types';
import { enrichFromWebsite, normalizeWebsite } from './enrich';
import { IntegrationModel } from '../integrations/integration.model';
import { getIntegration } from '../integrations/integrations.service';
import { OrganizationModel } from '../organizations/organization.model';
import { createCustomer, findDuplicate } from '../customers/customers.service';
import { enqueue, QUEUES } from '../../queue/queues';
import { publishRealtime } from '../../events/realtime';
import { normalizePhone } from '../../common/utils/phone';
import { normalizeEmail } from '../../common/utils/email';
import { BadRequest, NotFound } from '../../common/errors';
import { pageMeta, toSkip } from '../../common/utils/pagination';
import { logger } from '../../common/logger';
import ExcelJS from 'exceljs';
import { hasPermission } from '../permissions/permissions';
import type { AuthContext } from '../../types/express';

const ADAPTERS: Record<LeadSource, LeadSourceAdapter> = { osm: osmSource, google_places: googlePlacesSource, serpapi: serpApiSource };
type PaidSource = 'google_places' | 'serpapi';
const PAID: PaidSource[] = ['google_places', 'serpapi'];
const isPaid = (s: string): s is PaidSource => (PAID as string[]).includes(s);
export const SOURCE_INFO: Record<LeadSource, { label: string; free: boolean; maxResults: number; note: string }> = {
  osm: { label: 'OpenStreetMap (free)', free: true, maxResults: 200, note: 'Free, no key. Good coverage in cities; fewer phone numbers than Google. Website crawling fills in emails.' },
  google_places: { label: 'Google Places API (paid key)', free: false, maxResults: 60, note: 'Official Google data with phones, websites and ratings. About 0.03-0.04 USD per 20 results; Google gives a monthly free allowance.' },
  serpapi: { label: 'SerpAPI Google Maps (paid key)', free: false, maxResults: 120, note: 'What Google Maps shows. One SerpAPI credit per 20 results; 100 free searches a month on the free plan.' },
};

/** Which sources this organization can use right now. */
export const availableSources = async (orgId: string) => {
  const connected = await IntegrationModel.find({ organizationId: orgId, provider: { $in: PAID }, status: 'connected' }).select('provider').lean();
  const has = new Set(connected.map((c) => c.provider));
  return (Object.keys(SOURCE_INFO) as LeadSource[]).map((s) => ({ key: s, ...SOURCE_INFO[s], available: SOURCE_INFO[s].free || (isPaid(s) && has.has(s)) }));
};

export const createSearch = async (orgId: string, userId: string, input: { keyword: string; location: string; radiusKm: number; source: LeadSource; maxResults: number; enrich: boolean; checkHiring?: boolean; details?: boolean; checkJobs?: boolean }) => {
  if (isPaid(input.source) && !(await IntegrationModel.exists({ organizationId: orgId, provider: input.source, status: 'connected' }))) {
    throw BadRequest(`${SOURCE_INFO[input.source].label} is not connected. Add the key in Connections, or use the free OpenStreetMap search.`);
  }
  if (input.checkJobs && !(await IntegrationModel.exists({ organizationId: orgId, provider: 'serpapi', status: 'connected' }))) {
    throw BadRequest('Checking Google Jobs needs a SerpAPI key. Add it in Connections, or turn that option off.');
  }
  const s = await LeadSearchModel.create({ ...input, maxResults: Math.min(input.maxResults, SOURCE_INFO[input.source].maxResults), organizationId: orgId, createdBy: userId });
  await enqueue(QUEUES.imports, 'lead-search', { organizationId: orgId, searchId: String(s._id) }, { idempotencyKey: `lead-search-${s._id}` });
  return s.toObject();
};

/** Same business from one source twice (e.g. OSM node + building) is merged by name + phone/website/position. */
const dedupeKey = (l: FoundLead) => [
  l.name.toLowerCase().replace(/[^a-z0-9]/g, ''),
  l.phone?.replace(/\D/g, '').slice(-8) || normalizeWebsite(l.website)?.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] || (l.location ? `${l.location.lat.toFixed(3)},${l.location.lng.toFixed(3)}` : ''),
].join('|');

const update = async (orgId: string, id: string, set: Record<string, unknown>) => {
  await LeadSearchModel.updateOne({ _id: id }, { $set: set });
  await publishRealtime(orgId, 'lead_search.progress', { id, ...set }).catch(() => undefined);
};

/** Worker: run the search, save leads, then crawl websites for emails/phones/socials. */
export const processLeadSearch = async (data: { organizationId: string; searchId: string; finalAttempt?: boolean }) => {
  const s = await LeadSearchModel.findOne({ _id: data.searchId, organizationId: data.organizationId }).lean();
  if (!s || s.status === 'done') return { skipped: true };
  const orgId = data.organizationId;
  try {
    await update(orgId, data.searchId, { status: 'searching', error: null });
    const creds = isPaid(s.source) ? (await getIntegration<Record<string, string>>(orgId, s.source)).credentials : undefined;
    const { leads, center } = await ADAPTERS[s.source as LeadSource].search({ keyword: s.keyword, location: s.location, radiusKm: s.radiusKm, maxResults: s.maxResults, details: s.details !== false }, creds);
    const seen = new Set<string>();
    const unique = leads.filter((l) => { const k = dedupeKey(l); if (seen.has(k)) return false; seen.add(k); return true; });
    if (unique.length) {
      await LeadModel.bulkWrite(unique.map((l) => ({
        updateOne: {
          filter: { searchId: s._id, sourceId: l.sourceId },
          update: { $setOnInsert: {
            organizationId: s.organizationId, searchId: s._id, source: s.source, sourceId: l.sourceId, name: l.name.slice(0, 300), category: l.category, address: l.address,
            phone: l.phone, phones: l.phone ? [l.phone] : [], email: normalizeEmail(l.email) ?? undefined, emails: normalizeEmail(l.email) ? [normalizeEmail(l.email)] : [],
            website: normalizeWebsite(l.website), socials: l.socials ?? {}, rating: l.rating, reviews: l.reviews, openingHours: l.openingHours, location: l.location, mapsUrl: l.mapsUrl,
            amenities: s.details === false ? [] : (l.amenities ?? []), priceLevel: l.priceLevel,
          } },
          upsert: true,
        },
      })), { ordered: false });
    }
    if (s.checkJobs) await checkGoogleJobs(orgId, s);
    const toEnrich = s.enrich ? await LeadModel.countDocuments({ searchId: s._id, website: { $exists: true, $ne: null }, enrichedAt: null }) : 0;
    await update(orgId, data.searchId, { status: toEnrich ? 'enriching' : 'done', center, 'progress.found': await LeadModel.countDocuments({ searchId: s._id }), 'progress.toEnrich': toEnrich, ...(toEnrich ? {} : { completedAt: new Date() }) });
    if (toEnrich) await enrichSearch(orgId, data.searchId, { checkHiring: s.checkHiring, details: s.details });
    return { found: unique.length };
  } catch (err) {
    const retryable = err instanceof LeadSourceError ? err.retryable : false;
    const message = (err as Error).message;
    logger.warn({ err, searchId: data.searchId }, 'Lead search failed');
    if (retryable && data.finalAttempt === false) { await update(orgId, data.searchId, { error: `${message} Retrying…` }); throw err; } // BullMQ retries
    await update(orgId, data.searchId, { status: 'failed', error: message, completedAt: new Date() });
    return { failed: message };
  }
};

const HIRING_RANK = { hiring: 3, no_openings: 2, not_found: 1, unknown: 0 } as const;
/** Combines hiring evidence from several places (website, Google Jobs): strongest status wins, jobs and signals add up. */
export const mergeHiring = (a: Partial<Hiring> | undefined, b: Hiring): Hiring => {
  if (!a?.status || a.status === 'unknown') return b;
  const status = HIRING_RANK[a.status] >= HIRING_RANK[b.status] ? a.status : b.status;
  const jobs = [...(a.jobs ?? []), ...b.jobs].filter((j, i, all) => all.findIndex((x) => x.title === j.title) === i).slice(0, 15);
  return { status, international: !!a.international || b.international, signals: [...new Set([...(a.signals ?? []), ...b.signals])].slice(0, 10), jobs, careersUrl: a.careersUrl ?? b.careersUrl, checkedAt: new Date() };
};

/**
 * Google Jobs (SerpAPI): marks found businesses that have job listings, and adds hiring companies that were not on the map as new leads.
 * A failure here never fails the search: the businesses are still there.
 */
const checkGoogleJobs = async (orgId: string, s: { _id: Types.ObjectId; organizationId: Types.ObjectId; keyword: string; location: string }) => {
  try {
    const { credentials } = await getIntegration<Record<string, string>>(orgId, 'serpapi');
    const jobs = await searchGoogleJobs(credentials.apiKey!, s.keyword, s.location);
    const leads = await LeadModel.find({ searchId: s._id }).select('name hiring').lean();
    const byCompany = new Map<string, typeof jobs>();
    for (const j of jobs) byCompany.set(j.company, [...(byCompany.get(j.company) ?? []), j]);
    let matched = 0;
    const extra: typeof jobs[] = [];
    for (const [company, list] of byCompany) {
      const hits = leads.filter((l) => sameCompany(l.name, company));
      const hiring: Hiring = { status: 'hiring', international: list.some((j) => j.international), signals: ['listed on Google Jobs'], jobs: list.slice(0, 10).map((j) => ({ title: j.title, url: j.url, source: j.via ? `Google Jobs (${j.via})` : 'Google Jobs' })), checkedAt: new Date() };
      if (!hits.length) { extra.push(list); continue; }
      matched += hits.length;
      for (const l of hits) await LeadModel.updateOne({ _id: l._id }, { $set: { hiring: mergeHiring(l.hiring as Hiring | undefined, hiring) } });
    }
    if (extra.length) {
      await LeadModel.bulkWrite(extra.map((list) => ({
        updateOne: {
          filter: { searchId: s._id, sourceId: `jobs:${list[0]!.company.toLowerCase()}` },
          update: { $setOnInsert: {
            organizationId: s.organizationId, searchId: s._id, source: 'serpapi', sourceId: `jobs:${list[0]!.company.toLowerCase()}`, name: list[0]!.company.slice(0, 300),
            category: 'Hiring (found on Google Jobs)', address: { full: list[0]!.location }, phones: [], emails: [], amenities: [],
            hiring: { status: 'hiring', international: list.some((j) => j.international), signals: ['listed on Google Jobs'], jobs: list.slice(0, 10).map((j) => ({ title: j.title, url: j.url, source: j.via ? `Google Jobs (${j.via})` : 'Google Jobs' })), checkedAt: new Date() },
          } },
          upsert: true,
        },
      })), { ordered: false });
    }
    await update(orgId, String(s._id), { 'progress.jobs': jobs.length, 'progress.hiringCompanies': byCompany.size, 'progress.found': await LeadModel.countDocuments({ searchId: s._id }) });
    logger.info({ searchId: String(s._id), jobs: jobs.length, matched, added: extra.length }, 'Google Jobs checked');
  } catch (err) {
    logger.warn({ err, searchId: String(s._id) }, 'Google Jobs check failed');
    await update(orgId, String(s._id), { error: `Google Jobs check skipped: ${(err as Error).message}` });
  }
};

const enrichSearch = async (orgId: string, searchId: string, opts: { checkHiring?: boolean; details?: boolean } = {}) => {
  const CONCURRENCY = 5;
  let done = 0;
  for (;;) {
    const batch = await LeadModel.find({ searchId, website: { $exists: true, $ne: null }, enrichedAt: null }).limit(CONCURRENCY * 4).select('website phones emails socials phone email amenities hiring').lean({ flattenMaps: true });
    if (!batch.length) break;
    for (let i = 0; i < batch.length; i += CONCURRENCY) {
      await Promise.all(batch.slice(i, i + CONCURRENCY).map(async (l) => {
        const r = await enrichFromWebsite(l.website!, { hiring: opts.checkHiring !== false, amenities: opts.details !== false });
        const emails = [...new Set([...(l.emails ?? []), ...r.emails])];
        const phones = [...new Set([...(l.phones ?? []), ...r.phones])];
        const socials = { ...r.socials, ...((l.socials ?? {}) as Record<string, string>) };
        const amenities = [...new Set([...(l.amenities ?? []), ...r.amenities])];
        const hiring = r.hiring ? mergeHiring(l.hiring as Hiring | undefined, r.hiring) : l.hiring;
        await LeadModel.updateOne({ _id: l._id }, { $set: { emails, phones, socials, amenities, ...(hiring ? { hiring } : {}), email: l.email ?? emails[0], phone: l.phone ?? phones[0], enrichedAt: new Date(), enrichError: r.error } });
      }));
      done += Math.min(CONCURRENCY, batch.length - i);
      await update(orgId, searchId, { 'progress.enriched': done });
    }
  }
  await update(orgId, searchId, { status: 'done', completedAt: new Date() });
};

// ---------- who can see what: each person's searches and leads are their own; admins can see everyone's ----------
export type Viewer = Pick<AuthContext, 'orgId' | 'userId' | 'role'>;
const seesAll = (v: Viewer) => hasPermission(v.role, 'users:manage');
export type Scope = { scope?: 'mine' | 'all'; userId?: string };

const searchScope = (v: Viewer, q: Scope) => {
  const filter: Record<string, unknown> = { organizationId: new Types.ObjectId(v.orgId) };
  if (seesAll(v) && q.scope === 'all') { if (q.userId) filter.createdBy = new Types.ObjectId(q.userId); }
  else filter.createdBy = new Types.ObjectId(v.userId);
  return filter;
};

const ownedSearch = async (v: Viewer, id: string) => {
  const s = await LeadSearchModel.findOne({ _id: id, organizationId: v.orgId }).lean();
  if (!s || (!seesAll(v) && String(s.createdBy) !== v.userId)) throw NotFound('Search');
  return s;
};

export const listSearches = async (v: Viewer, q: { page: number; limit: number } & Scope) => {
  const filter = searchScope(v, q);
  const [items, total] = await Promise.all([
    LeadSearchModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('createdBy', 'fullName').lean(),
    LeadSearchModel.countDocuments(filter),
  ]);
  return { items: items.map((s) => ({ ...s, mine: String((s.createdBy as { _id?: unknown } | null)?._id) === v.userId })), meta: pageMeta(q, total) };
};

/** A search still "running" after this long has died (server restart, lost job): show it as failed so it can be run again. */
const STALE_MS = 20 * 60_000;

export const getSearch = async (v: Viewer, id: string) => {
  let s = await ownedSearch(v, id);
  if (['queued', 'searching', 'enriching'].includes(s.status) && Date.now() - new Date(s.updatedAt as Date).getTime() > STALE_MS) {
    const done = s.status === 'enriching'; // results were found; only the website check stopped
    await LeadSearchModel.updateOne({ _id: s._id }, { status: done ? 'done' : 'failed', completedAt: new Date(), ...(done ? {} : { error: s.error || 'The search stopped before it finished. Please run it again.' }) });
    s = await ownedSearch(v, id);
  }
  const [withEmail, withPhone, withWebsite, imported] = await Promise.all([
    LeadModel.countDocuments({ searchId: id, email: { $nin: [null, ''] } }),
    LeadModel.countDocuments({ searchId: id, phone: { $nin: [null, ''] } }),
    LeadModel.countDocuments({ searchId: id, website: { $nin: [null, ''] } }),
    LeadModel.countDocuments({ searchId: id, status: { $in: ['imported', 'duplicate'] } }),
  ]);
  return { ...s, counts: { withEmail, withPhone, withWebsite, imported } };
};

// ---------- Excel-style filtering ----------
export const HAS_OPTIONS = ['email', 'phone', 'website', 'social', 'email_or_phone', 'no_email', 'no_phone', 'no_website'] as const;
export const SORTS = ['oldest', 'newest', 'name', '-name', 'rating', '-rating', 'reviews', '-reviews', 'city', 'category'] as const;
export const BLANK = '__blank__';
const SOCIAL_KEYS = ['facebook', 'instagram', 'linkedin', 'twitter', 'youtube', 'tiktok', 'whatsapp'];
export type LeadQuery = Scope & {
  searchId?: string; search?: string; categories?: string[]; cities?: string[]; has?: (typeof HAS_OPTIONS)[number][];
  minRating?: number; minReviews?: number; status?: string[]; sources?: string[]; sort?: (typeof SORTS)[number];
  /** Must have every ticked amenity (pool AND bar …). */
  amenities?: string[];
  /** Any of: hiring, international, no_openings, not_found, unknown. */
  hiring?: (typeof HIRING_FILTERS)[number][];
  maxPrice?: number;
};
export const HIRING_FILTERS = ['hiring', 'international', 'no_openings', 'not_found', 'unknown'] as const;
const HIRING_COND: Record<(typeof HIRING_FILTERS)[number], Record<string, unknown>> = {
  hiring: { 'hiring.status': 'hiring' }, international: { 'hiring.international': true }, no_openings: { 'hiring.status': 'no_openings' },
  not_found: { 'hiring.status': 'not_found' }, unknown: { $or: [{ 'hiring.status': 'unknown' }, { 'hiring.status': { $exists: false } }] },
};

const filled = (field: string) => ({ [field]: { $nin: [null, ''] } });
const empty = (field: string) => ({ [field]: { $in: [null, ''] } });
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const valuesIn = (field: string, values: string[]) => {
  const real = values.filter((x) => x !== BLANK);
  const parts: Record<string, unknown>[] = [];
  if (real.length) parts.push({ [field]: { $in: real } });
  if (values.includes(BLANK)) parts.push(empty(field));
  return parts.length === 1 ? parts[0] : { $or: parts };
};
const HAS: Record<(typeof HAS_OPTIONS)[number], Record<string, unknown>> = {
  email: filled('email'), phone: filled('phone'), website: filled('website'),
  social: { $or: SOCIAL_KEYS.map((k) => ({ [`socials.${k}`]: { $exists: true } })) },
  email_or_phone: { $or: [filled('email'), filled('phone')] },
  no_email: empty('email'), no_phone: empty('phone'), no_website: empty('website'),
};

/** Mongo filter for a lead query, limited to searches the viewer may see. `omit` leaves out one column filter (for that column's value list). */
type Omit1 = 'category' | 'city' | 'amenities' | 'hiring';
const leadQueryFilter = async (v: Viewer, q: LeadQuery, omit?: Omit1) => {
  const and: Record<string, unknown>[] = [];
  const filter: Record<string, unknown> = { organizationId: new Types.ObjectId(v.orgId) };
  if (q.searchId) filter.searchId = (await ownedSearch(v, q.searchId))._id;
  else if (!(seesAll(v) && q.scope === 'all' && !q.userId)) filter.searchId = { $in: await LeadSearchModel.find(searchScope(v, q)).distinct('_id') };
  if (q.search?.trim()) {
    const rx = { $regex: escape(q.search.trim()), $options: 'i' };
    and.push({ $or: ['name', 'category', 'address.full', 'address.city', 'email', 'phone', 'website'].map((f) => ({ [f]: rx })) });
  }
  if (q.categories?.length && omit !== 'category') and.push(valuesIn('category', q.categories));
  if (q.cities?.length && omit !== 'city') and.push(valuesIn('address.city', q.cities));
  for (const h of q.has ?? []) and.push(HAS[h]);
  if (q.minRating !== undefined) and.push({ rating: { $gte: q.minRating } });
  if (q.minReviews !== undefined) and.push({ reviews: { $gte: q.minReviews } });
  if (q.status?.length) and.push({ status: { $in: q.status } });
  if (q.sources?.length) and.push({ source: { $in: q.sources } });
  if (q.amenities?.length && omit !== 'amenities') and.push({ amenities: { $all: q.amenities } });
  if (q.hiring?.length && omit !== 'hiring') and.push(q.hiring.length === 1 ? HIRING_COND[q.hiring[0]!] : { $or: q.hiring.map((h) => HIRING_COND[h]) });
  if (q.maxPrice !== undefined) and.push({ priceLevel: { $lte: q.maxPrice } });
  if (and.length) filter.$and = and;
  return filter;
};

const SORT: Record<(typeof SORTS)[number], Record<string, 1 | -1>> = {
  oldest: { createdAt: 1, _id: 1 }, newest: { createdAt: -1, _id: -1 }, name: { name: 1, _id: 1 }, '-name': { name: -1, _id: 1 },
  rating: { rating: -1, reviews: -1, _id: 1 }, '-rating': { rating: 1, _id: 1 }, reviews: { reviews: -1, _id: 1 }, '-reviews': { reviews: 1, _id: 1 },
  city: { 'address.city': 1, name: 1 }, category: { category: 1, name: 1 },
};

export const listLeads = async (v: Viewer, q: { page: number; limit: number } & LeadQuery) => {
  const filter = await leadQueryFilter(v, q);
  const [items, total] = await Promise.all([
    LeadModel.find(filter).sort(SORT[q.sort ?? 'oldest']).skip(toSkip(q)).limit(q.limit).populate('searchId', 'keyword location').lean({ flattenMaps: true }),
    LeadModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

/** The values in each filterable column with how many rows have them (like Excel's filter list). */
export const leadFacets = async (v: Viewer, q: LeadQuery) => {
  const values = async (field: string, omit: Omit1 | undefined) => {
    const rows = await LeadModel.aggregate([
      { $match: await leadQueryFilter(v, q, omit) },
      { $group: { _id: { $ifNull: [`$${field}`, ''] }, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } }, { $limit: 300 },
    ]);
    const merged = new Map<string, number>();
    for (const r of rows) { const k = r._id === '' ? BLANK : String(r._id); merged.set(k, (merged.get(k) ?? 0) + r.count); }
    return [...merged].map(([value, count]) => ({ value, count }));
  };
  const base = await leadQueryFilter(v, q);
  const [categories, cities, sources, amenityRows, hiringRows, totals] = await Promise.all([
    values('category', 'category'), values('address.city', 'city'), values('source', undefined),
    LeadModel.aggregate([{ $match: await leadQueryFilter(v, q, 'amenities') }, { $unwind: '$amenities' }, { $group: { _id: '$amenities', count: { $sum: 1 } } }]),
    LeadModel.aggregate([{ $match: await leadQueryFilter(v, q, 'hiring') }, { $group: {
      _id: null,
      hiring: { $sum: { $cond: [{ $eq: ['$hiring.status', 'hiring'] }, 1, 0] } },
      international: { $sum: { $cond: [{ $eq: ['$hiring.international', true] }, 1, 0] } },
      no_openings: { $sum: { $cond: [{ $eq: ['$hiring.status', 'no_openings'] }, 1, 0] } },
      not_found: { $sum: { $cond: [{ $eq: ['$hiring.status', 'not_found'] }, 1, 0] } },
      unknown: { $sum: { $cond: [{ $in: [{ $ifNull: ['$hiring.status', 'unknown'] }, ['unknown']] }, 1, 0] } },
    } }]),
    LeadModel.aggregate([{ $match: base }, { $group: {
      _id: null, total: { $sum: 1 },
      email: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$email', ''] } }, 0] }, 1, 0] } },
      phone: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$phone', ''] } }, 0] }, 1, 0] } },
      website: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$website', ''] } }, 0] }, 1, 0] } },
      added: { $sum: { $cond: [{ $in: ['$status', ['imported', 'duplicate']] }, 1, 0] } },
      hiring: { $sum: { $cond: [{ $eq: ['$hiring.status', 'hiring'] }, 1, 0] } },
      international: { $sum: { $cond: [{ $eq: ['$hiring.international', true] }, 1, 0] } },
      withAmenities: { $sum: { $cond: [{ $gt: [{ $size: { $ifNull: ['$amenities', []] } }, 0] }, 1, 0] } },
    } }]),
  ]);
  const amenityCount = new Map(amenityRows.map((r: { _id: string; count: number }) => [r._id, r.count]));
  const amenities = AMENITIES.filter((a) => amenityCount.has(a.key)).map((a) => ({ value: a.key, label: a.label, group: a.group, count: amenityCount.get(a.key)! })).sort((a, b) => b.count - a.count);
  const h = hiringRows[0] ?? { hiring: 0, international: 0, no_openings: 0, not_found: 0, unknown: 0 };
  const hiring = HIRING_FILTERS.map((k) => ({ value: k, count: (h as Record<string, number>)[k] ?? 0 }));
  const t = totals[0] ?? { total: 0, email: 0, phone: 0, website: 0, added: 0, hiring: 0, international: 0, withAmenities: 0 };
  return {
    categories, cities, sources, amenities, hiring,
    totals: { total: t.total, withEmail: t.email, withPhone: t.phone, withWebsite: t.website, inContacts: t.added, hiring: t.hiring, hiringInternational: t.international, withAmenities: t.withAmenities },
  };
};

/**
 * Adds leads to Contacts: the rows matching the filters, or the selected ids. Existing contacts (same phone or email) are linked, not duplicated.
 * Consent stays "unknown": marketing messages are blocked until the person opts in, so this is safe by default.
 */
export const importLeads = async (v: Viewer, input: { query?: LeadQuery; ids?: string[]; tags?: string[] }) => {
  const filter = await leadQueryFilter(v, input.query ?? {});
  if (input.ids?.length) filter._id = { $in: input.ids.map((i) => new Types.ObjectId(i)) };
  const org = await OrganizationModel.findById(v.orgId).select('settings.defaultCountry').lean();
  const country = org?.settings?.defaultCountry ?? undefined;
  const leads = await LeadModel.find({ ...filter, status: 'new' }).limit(5000).lean({ flattenMaps: true });
  const searches = new Map((await LeadSearchModel.find({ _id: { $in: [...new Set(leads.map((l) => String(l.searchId)))] } }).select('keyword location').lean()).map((s) => [String(s._id), s]));
  const tags = [...new Set(['lead-finder', ...(input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)])];
  const r = { imported: 0, duplicates: 0, skipped: 0, matched: leads.length };
  for (const l of leads) {
    const phone = [l.phone, ...(l.phones ?? [])].map((p) => normalizePhone(p, l.address?.country || country)).find(Boolean) ?? null;
    const email = [l.email, ...(l.emails ?? [])].map((e) => normalizeEmail(e)).find(Boolean) ?? null;
    if (!phone && !email) { await LeadModel.updateOne({ _id: l._id }, { status: 'skipped' }); r.skipped++; continue; }
    const dup = await findDuplicate(v.orgId, phone, email);
    if (dup) { await LeadModel.updateOne({ _id: l._id }, { status: 'duplicate', customerId: dup._id }); r.duplicates++; continue; }
    const socials = (l.socials ?? {}) as Record<string, string>;
    const countryCode = /^[A-Za-z]{2}$/.test(l.address?.country ?? '') ? l.address!.country!.toUpperCase() : undefined;
    const s = searches.get(String(l.searchId));
    const hiring = l.hiring as Hiring | undefined;
    const amenityLabels = (l.amenities ?? []).map((a) => AMENITY_LABEL[a] ?? a);
    const leadTags = [...tags, ...(hiring?.status === 'hiring' ? ['hiring'] : []), ...(hiring?.international ? ['hiring-international'] : [])];
    try {
      const c = await createCustomer(v.orgId, v.userId, {
        fullName: l.name, companyName: l.name, phone, email, category: l.category, tags: leadTags, source: 'lead_finder', country: countryCode,
        address: { line1: l.address?.street || l.address?.full, city: l.address?.city, postalCode: l.address?.postalCode },
        notes: `Found with Lead Finder${s ? `: "${s.keyword}" near ${s.location}` : ''} (${SOURCE_INFO[l.source as LeadSource].label}).`,
        customFields: Object.fromEntries(Object.entries({
          website: l.website, rating: l.rating, reviews: l.reviews, mapsUrl: l.mapsUrl, ...socials,
          amenities: amenityLabels.join(', ') || undefined, priceLevel: l.priceLevel,
          hiring: hiring?.status && hiring.status !== 'unknown' ? hiring.status.replace('_', ' ') : undefined,
          hiresInternationally: hiring?.international ? 'yes' : undefined,
          openJobs: hiring?.jobs?.map((j) => j.title).join('; ') || undefined, careersPage: hiring?.careersUrl,
        }).filter(([, x]) => x !== undefined && x !== null && x !== '')),
      });
      await LeadModel.updateOne({ _id: l._id }, { status: 'imported', customerId: c._id });
      r.imported++;
    } catch (err) {
      // Created meanwhile (a WhatsApp message, another import): link the lead to that contact instead of dropping it.
      const raced = (err as { code?: number }).code === 11000 ? await findDuplicate(v.orgId, phone, email) : null;
      if (raced) { await LeadModel.updateOne({ _id: l._id }, { status: 'duplicate', customerId: raced._id }); r.duplicates++; continue; }
      logger.warn({ err, leadId: String(l._id) }, 'Lead import skipped');
      await LeadModel.updateOne({ _id: l._id }, { status: 'skipped' });
      r.skipped++;
    }
  }
  return r;
};

// ---------- downloads: CSV and Excel, with only the columns you pick ----------
type LeanLead = Awaited<ReturnType<typeof LeadModel.find>>[number] & { socials?: Record<string, string> };
type Col = { header: string; width: number; link?: boolean; get: (l: LeanLead, s?: { keyword: string; location: string }) => unknown };
const so = (l: LeanLead, k: string) => ((l.socials ?? {}) as Record<string, string>)[k];
export const EXPORT_COLUMNS: Record<string, Col> = {
  name: { header: 'Name', width: 32, get: (l) => l.name },
  category: { header: 'Category', width: 18, get: (l) => l.category },
  phone: { header: 'Phone', width: 18, get: (l) => l.phone },
  otherPhones: { header: 'Other phones', width: 22, get: (l) => (l.phones ?? []).filter((p) => p !== l.phone).join(' ') },
  email: { header: 'Email', width: 28, get: (l) => l.email },
  otherEmails: { header: 'Other emails', width: 30, get: (l) => (l.emails ?? []).filter((e) => e !== l.email).join(' ') },
  website: { header: 'Website', width: 30, link: true, get: (l) => l.website },
  address: { header: 'Address', width: 40, get: (l) => l.address?.full ?? l.address?.street },
  city: { header: 'City', width: 16, get: (l) => l.address?.city },
  postalCode: { header: 'Postal code', width: 12, get: (l) => l.address?.postalCode },
  country: { header: 'Country', width: 10, get: (l) => l.address?.country },
  rating: { header: 'Rating', width: 8, get: (l) => l.rating },
  reviews: { header: 'Reviews', width: 9, get: (l) => l.reviews },
  openingHours: { header: 'Opening hours', width: 30, get: (l) => l.openingHours },
  facebook: { header: 'Facebook', width: 28, link: true, get: (l) => so(l, 'facebook') },
  instagram: { header: 'Instagram', width: 28, link: true, get: (l) => so(l, 'instagram') },
  linkedin: { header: 'LinkedIn', width: 28, link: true, get: (l) => so(l, 'linkedin') },
  twitter: { header: 'X / Twitter', width: 24, link: true, get: (l) => so(l, 'twitter') },
  youtube: { header: 'YouTube', width: 24, link: true, get: (l) => so(l, 'youtube') },
  tiktok: { header: 'TikTok', width: 24, link: true, get: (l) => so(l, 'tiktok') },
  whatsapp: { header: 'WhatsApp link', width: 24, link: true, get: (l) => so(l, 'whatsapp') },
  latitude: { header: 'Latitude', width: 11, get: (l) => l.location?.lat },
  longitude: { header: 'Longitude', width: 11, get: (l) => l.location?.lng },
  mapsUrl: { header: 'Map link', width: 30, link: true, get: (l) => l.mapsUrl },
  amenities: { header: 'Services & amenities', width: 40, get: (l) => (l.amenities ?? []).map((a) => AMENITY_LABEL[a] ?? a).join(', ') },
  priceLevel: { header: 'Price level', width: 10, get: (l) => (l.priceLevel === undefined || l.priceLevel === null ? '' : '$'.repeat(Math.max(1, l.priceLevel))) },
  hiringStatus: { header: 'Hiring', width: 14, get: (l) => ({ hiring: 'Hiring', no_openings: 'No openings', not_found: 'No hiring info', unknown: 'Not checked' } as Record<string, string>)[(l.hiring as Hiring | undefined)?.status ?? 'unknown'] },
  international: { header: 'Hires internationally', width: 12, get: (l) => ((l.hiring as Hiring | undefined)?.international ? 'Yes' : '') },
  jobs: { header: 'Open jobs', width: 40, get: (l) => ((l.hiring as Hiring | undefined)?.jobs ?? []).map((j) => j.title).join('; ') },
  hiringSignals: { header: 'Hiring signals', width: 36, get: (l) => ((l.hiring as Hiring | undefined)?.signals ?? []).join('; ') },
  careersUrl: { header: 'Careers page', width: 30, link: true, get: (l) => (l.hiring as Hiring | undefined)?.careersUrl },
  search: { header: 'Search', width: 28, get: (_l, s) => (s ? `${s.keyword} near ${s.location}` : '') },
  source: { header: 'Source', width: 14, get: (l) => SOURCE_INFO[l.source as LeadSource]?.label ?? l.source },
  status: { header: 'Status', width: 12, get: (l) => ({ new: 'Not added', imported: 'Added to contacts', duplicate: 'Already a contact', skipped: 'Skipped' } as Record<string, string>)[l.status] ?? l.status },
  foundAt: { header: 'Found on', width: 18, get: (l) => l.createdAt },
};
export const DEFAULT_EXPORT_COLUMNS = ['name', 'category', 'phone', 'otherPhones', 'email', 'otherEmails', 'website', 'address', 'city', 'postalCode', 'country', 'rating', 'reviews', 'amenities', 'hiringStatus', 'international', 'jobs', 'careersUrl', 'facebook', 'instagram', 'linkedin', 'mapsUrl', 'source', 'status'];
const EXPORT_LIMIT = 20_000;

export const exportLeadRows = async (v: Viewer, q: LeadQuery & { ids?: string[]; columns?: string[] }) => {
  const filter = await leadQueryFilter(v, q);
  if (q.ids?.length) filter._id = { $in: q.ids.map((i) => new Types.ObjectId(i)) };
  const keys = (q.columns?.length ? q.columns : DEFAULT_EXPORT_COLUMNS).filter((k) => EXPORT_COLUMNS[k]);
  const leads = (await LeadModel.find(filter).sort(SORT[q.sort ?? 'oldest']).limit(EXPORT_LIMIT).lean({ flattenMaps: true })) as LeanLead[];
  const searches = new Map((await LeadSearchModel.find({ _id: { $in: [...new Set(leads.map((l) => String(l.searchId)))] } }).select('keyword location').lean()).map((s) => [String(s._id), s]));
  const cols = keys.map((k) => ({ key: k, ...EXPORT_COLUMNS[k] }));
  return { cols, rows: leads.map((l) => cols.map((c) => c.get(l, searches.get(String(l.searchId))))), truncated: leads.length === EXPORT_LIMIT };
};

export const leadsCsv = (d: Awaited<ReturnType<typeof exportLeadRows>>) => `\uFEFF${[d.cols.map((c) => c.header), ...d.rows].map((r) => r.map(csvCell).join(',')).join('\n')}`;

/** A real .xlsx: bold frozen header, Excel filter buttons on every column, clickable links, and a sheet saying what was exported. */
export const leadsXlsx = async (d: Awaited<ReturnType<typeof exportLeadRows>>, about: [string, string][]) => {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Lead Finder';
  wb.created = new Date();
  const ws = wb.addWorksheet('Leads', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = d.cols.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  for (const r of d.rows) {
    ws.addRow(r.map((x) => {
      if (x === undefined || x === null) return null;
      if (typeof x === 'string' && /^[=+\-@]/.test(x)) return `'${x}`; // never a formula
      return x;
    }));
  }
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
  head.alignment = { vertical: 'middle' };
  if (d.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: d.rows.length + 1, column: d.cols.length } };
  d.cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.key === 'foundAt') col.numFmt = 'yyyy-mm-dd hh:mm';
    if (c.key === 'rating') col.numFmt = '0.0';
    if (!c.link && c.key !== 'email') return;
    col.eachCell((cell, row) => {
      if (row === 1 || typeof cell.value !== 'string' || !cell.value) return;
      const url = c.key === 'email' ? `mailto:${cell.value}` : cell.value;
      if (!/^(https?:|mailto:)/i.test(url)) return;
      cell.value = { text: cell.value, hyperlink: url };
      cell.font = { color: { argb: 'FF2563EB' }, underline: true };
    });
  });
  const info = wb.addWorksheet('About this file');
  info.columns = [{ width: 22 }, { width: 70 }];
  [...about, ['Rows', String(d.rows.length) + (d.truncated ? ` (first ${EXPORT_LIMIT})` : '')], ['Exported at', new Date().toISOString()]].forEach((r) => info.addRow(r));
  info.getColumn(1).font = { bold: true };
  return Buffer.from(await wb.xlsx.writeBuffer());
};

export const deleteSearch = async (v: Viewer, id: string) => {
  const s = await ownedSearch(v, id);
  await LeadSearchModel.deleteOne({ _id: s._id });
  await LeadModel.deleteMany({ organizationId: v.orgId, searchId: s._id });
};

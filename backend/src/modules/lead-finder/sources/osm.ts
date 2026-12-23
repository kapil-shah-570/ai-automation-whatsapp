import { httpJson } from '../../../common/utils/http';
import { logger } from '../../../common/logger';
import { osmAmenities } from '../insights';
import { LeadSourceError, USER_AGENT, type FoundLead, type LeadSourceAdapter, type SearchParams } from './types';

/**
 * Free source: OpenStreetMap. No key, no cost.
 * 1. Nominatim turns the place name into coordinates.
 * 2. Overpass finds businesses around them by category tag (e.g. amenity=restaurant) and/or by name.
 * Public servers ask for light use (about 1 request a second); heavy users should run their own Overpass.
 */
const NOMINATIM = process.env.OSM_NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
/**
 * Public Overpass servers, tried in order until one gives real results. Checked Dec 2026: openstreetmap.fr answers in about 1 s,
 * overpass-api.de works but often queues for 30 s or more, and some mirrors answer "200 OK" with an error page when their database is down.
 */
const OVERPASS = (process.env.OSM_OVERPASS_URLS || [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
].join(',')).split(',').map((s) => s.trim()).filter(Boolean);

/** Everyday words → OpenStreetMap tags. Anything else is searched by business name. */
const CATEGORY_TAGS: [RegExp, string[]][] = [
  [/restaurant|food|eatery|diner|momo/i, ['amenity=restaurant', 'amenity=fast_food']],
  [/caf[eé]|coffee/i, ['amenity=cafe']],
  [/\bbar\b|pub/i, ['amenity=bar', 'amenity=pub']],
  [/hotel/i, ['tourism=hotel']],
  [/guest ?house|homestay|lodge/i, ['tourism=guest_house', 'tourism=hostel']],
  [/hostel/i, ['tourism=hostel']],
  [/travel|tour/i, ['shop=travel_agency', 'office=travel_agent']],
  [/school/i, ['amenity=school']],
  [/college|university|campus/i, ['amenity=college', 'amenity=university']],
  [/kindergarten|preschool|montessori/i, ['amenity=kindergarten']],
  [/hospital/i, ['amenity=hospital']],
  [/clinic|doctor|medical/i, ['amenity=clinic', 'amenity=doctors']],
  [/dentist|dental/i, ['amenity=dentist']],
  [/pharmac|chemist|medicine/i, ['amenity=pharmacy', 'shop=chemist']],
  [/vet/i, ['amenity=veterinary']],
  [/bank/i, ['amenity=bank']],
  [/gym|fitness/i, ['leisure=fitness_centre']],
  [/salon|hair|barber/i, ['shop=hairdresser']],
  [/beauty|spa|nail/i, ['shop=beauty', 'leisure=spa']],
  [/supermarket|grocery|mart/i, ['shop=supermarket', 'shop=convenience']],
  [/bakery|cake/i, ['shop=bakery', 'shop=pastry']],
  [/cloth|fashion|boutique/i, ['shop=clothes', 'shop=boutique']],
  [/electronic|mobile|phone shop/i, ['shop=electronics', 'shop=mobile_phone']],
  [/computer|laptop/i, ['shop=computer']],
  [/hardware/i, ['shop=hardware', 'shop=doityourself']],
  [/furniture/i, ['shop=furniture']],
  [/jewel/i, ['shop=jewelry']],
  [/optic|glasses/i, ['shop=optician']],
  [/car repair|garage|mechanic|workshop/i, ['shop=car_repair']],
  [/car deal|car shop|showroom/i, ['shop=car']],
  [/lawyer|law firm|advocate|legal/i, ['office=lawyer']],
  [/account|audit|tax/i, ['office=accountant', 'office=tax_advisor']],
  [/real estate|estate agent|property/i, ['office=estate_agent']],
  [/insurance/i, ['office=insurance']],
  [/software|it company|\bit\b|web design|digital agency/i, ['office=it', 'office=company']],
  [/consult/i, ['office=consulting']],
  [/book ?shop|book ?store/i, ['shop=books']],
  [/florist|flower/i, ['shop=florist']],
  [/photo/i, ['shop=photo', 'craft=photographer']],
  [/resort/i, ['tourism=hotel', 'leisure=resort']],
  [/night ?club|disco|\bclub\b/i, ['amenity=nightclub']],
  [/casino/i, ['amenity=casino']],
  [/swimming|pool/i, ['leisure=swimming_pool', 'leisure=sports_centre']],
  [/recruit|manpower|employment agency|staffing|placement/i, ['office=employment_agency']],
  [/construction|builder|contractor/i, ['office=construction_company', 'craft=builder']],
  [/company|corporate|firm\b/i, ['office=company']],
  [/factory|manufactur|industr/i, ['man_made=works', 'industrial=factory']],
  [/ngo|non-?profit|charity/i, ['office=ngo']],
];
const BUSINESS_KEYS = ['shop', 'amenity', 'office', 'craft', 'tourism', 'healthcare', 'leisure', 'industrial'];

const esc = (s: string) => s.replace(/[\\"]/g, '\\$&').replace(/[.*+?^${}()|[\]]/g, '\\\\$&');

export const buildOverpassQuery = (keyword: string, lat: number, lng: number, radiusM: number, limit: number) => {
  const tags = CATEGORY_TAGS.filter(([rx]) => rx.test(keyword)).flatMap(([, t]) => t);
  const around = `(around:${Math.round(radiusM)},${lat},${lng})`;
  const parts = [...new Set(tags)].map((t) => { const [k, v] = t.split('='); return `nwr["${k}"="${v}"]["name"]${around};`; });
  // Name search finds anything the category table does not cover ("Everest Momo", "dental care").
  // One regex scan; non-business matches (streets, rivers) are dropped when results are read.
  parts.push(`nwr["name"~"${esc(keyword.trim())}",i]${around};`);
  return `[out:json][timeout:90];(${parts.join('')});out center tags ${limit};`;
};

const geocode = async (location: string) => {
  const r = await httpJson<{ lat: string; lon: string; display_name: string }[]>(`${NOMINATIM}/search?format=jsonv2&limit=1&accept-language=en&q=${encodeURIComponent(location)}`, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', 'Accept-Language': 'en' }, timeoutMs: 20_000 })
    .catch((e: Error) => { throw new LeadSourceError(`Location lookup is not reachable right now (${e.message}). It will retry automatically.`, true); });
  if (!r.ok) throw new LeadSourceError(`Location lookup failed (HTTP ${r.status})`, r.status >= 500 || r.status === 429);
  const hit = Array.isArray(r.data) ? r.data[0] : undefined;
  if (!hit) throw new LeadSourceError(`Could not find the place "${location}". Try adding the city and country, e.g. "Thamel, Kathmandu, Nepal".`);
  return { lat: Number(hit.lat), lng: Number(hit.lon), label: hit.display_name };
};

type OsmElement = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

export const osmElementToLead = (el: OsmElement): FoundLead | null => {
  const t = el.tags ?? {};
  if (!t.name || !(BUSINESS_KEYS.some((k) => t[k]) || t.man_made === 'works')) return null; // man_made only for factories, not bridges or towers
  const pos = el.center ?? (el.lat !== undefined ? { lat: el.lat, lon: el.lon! } : undefined);
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ') || undefined;
  const city = t['addr:city'] || t['addr:suburb'] || t['addr:place'] || undefined;
  const full = t['addr:full'] || [street, city, t['addr:postcode'], t['addr:country']].filter(Boolean).join(', ') || undefined;
  const socials = Object.fromEntries(['facebook', 'instagram', 'twitter', 'linkedin', 'youtube', 'tiktok'].map((k) => [k, t[`contact:${k}`]]).filter(([, v]) => v)) as Record<string, string>;
  const category = BUSINESS_KEYS.map((k) => t[k]).find(Boolean) ?? (t.man_made === 'works' ? 'factory' : undefined);
  return {
    sourceId: `${el.type}/${el.id}`,
    // English name when mapped (e.g. Nepali or Arabic script places), local name kept alongside.
    name: t['name:en'] && t['name:en'] !== t.name ? `${t['name:en']} (${t.name})` : t.name,
    category: category?.replace(/_/g, ' '),
    address: { full, street, city, postalCode: t['addr:postcode'], country: t['addr:country'] },
    phone: (t.phone || t['contact:phone'] || t['contact:mobile'] || t.mobile)?.split(';')[0]?.trim(),
    email: (t.email || t['contact:email'])?.split(';')[0]?.trim(),
    website: t.website || t['contact:website'] || t.url,
    socials,
    openingHours: t.opening_hours,
    location: pos ? { lat: pos.lat, lng: pos.lon } : undefined,
    mapsUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    amenities: osmAmenities(t),
  };
};

/** The error an Overpass server reports, from its JSON "remark" or its HTML error page (often sent with HTTP 200). */
export const overpassError = (data: unknown): string | undefined => {
  if (data && typeof data === 'object') {
    const remark = (data as { remark?: string }).remark;
    if (remark && /error|timeout|out of memory/i.test(remark)) return remark.replace(/^runtime error:\s*/i, '').trim();
    return Array.isArray((data as { elements?: unknown }).elements) ? undefined : 'unexpected answer';
  }
  const text = String(data ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  return text.match(/Error\s*:\s*([^]*?)(?=\s{2}|$)/i)?.[1]?.trim().slice(0, 160) || text.trim().slice(0, 120) || 'empty answer';
};

const overpass = async (query: string) => {
  const problems: string[] = [];
  for (const url of OVERPASS) {
    const host = new URL(url).hostname;
    const r = await httpJson<{ elements?: OsmElement[]; remark?: string }>(url, {
      method: 'POST', body: new URLSearchParams({ data: query }).toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT, Accept: 'application/json' }, timeoutMs: 60_000,
    }).catch((e: Error) => ({ ok: false, status: 0, data: (e.name === 'AbortError' ? 'timed out after 60 s' : e.message) as unknown }) as { ok: false; status: number; data: unknown });
    const problem = r.ok ? overpassError(r.data) : `HTTP ${r.status || 'error'}${typeof r.data === 'string' && r.data ? `: ${overpassError(r.data)}` : ''}`;
    // A "too much data / timeout" remark still comes with the elements found so far: use them.
    if (r.ok && Array.isArray((r.data as { elements?: unknown }).elements) && (r.data as { elements: unknown[] }).elements.length) return (r.data as { elements: OsmElement[] }).elements;
    if (!problem) return (r.data as { elements: OsmElement[] }).elements;
    problems.push(`${host}: ${problem}`);
    logger.warn({ host, problem }, 'Overpass server failed, trying the next one');
  }
  throw new LeadSourceError(`The free map servers are not answering right now (${problems.join('; ')}). Try again in a few minutes, use a smaller distance, or use a Google key.`, true);
};

export const osmSource: LeadSourceAdapter = {
  source: 'osm',
  search: async (p: SearchParams) => {
    const center = await geocode(p.location);
    const elements = await overpass(buildOverpassQuery(p.keyword, center.lat, center.lng, p.radiusKm * 1000, p.maxResults * 2));
    const leads = elements.map(osmElementToLead).filter((l): l is FoundLead => !!l).slice(0, p.maxResults);
    return { leads, center };
  },
};

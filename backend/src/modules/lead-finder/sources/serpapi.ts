import { httpJson } from '../../../common/utils/http';
import { LeadSourceError, type FoundLead, type LeadSourceAdapter } from './types';
import { detectAmenities, INTERNATIONAL_RX } from '../insights';

/**
 * Paid source: SerpAPI "Google Maps" engine. Returns what Google Maps shows (name, address, phone, website, rating),
 * without you scraping Google yourself. 20 results per page; one page = one SerpAPI search credit.
 */
type Local = {
  place_id?: string; data_id?: string; title: string; address?: string; phone?: string; website?: string; type?: string; rating?: number; reviews?: number;
  gps_coordinates?: { latitude: number; longitude: number }; hours?: string; operating_hours?: Record<string, string>;
  service_options?: Record<string, boolean>; extensions?: Record<string, string[]>[]; price?: string; types?: string[]; description?: string;
};
const SERVICE_OPTION: Record<string, string> = { delivery: 'delivery', no_contact_delivery: 'delivery', takeout: 'takeaway', curbside_pickup: 'takeaway', outdoor_seating: 'outdoor', reservations: 'reservations' };

export const serpLocalToLead = (l: Local): FoundLead => ({
  sourceId: l.place_id ?? l.data_id ?? `${l.title}|${l.address ?? ''}`,
  name: l.title,
  category: l.type,
  address: { full: l.address },
  phone: l.phone,
  website: l.website,
  rating: l.rating,
  reviews: l.reviews,
  openingHours: l.hours,
  location: l.gps_coordinates ? { lat: l.gps_coordinates.latitude, lng: l.gps_coordinates.longitude } : undefined,
  mapsUrl: l.place_id ? `https://www.google.com/maps/place/?q=place_id:${l.place_id}` : undefined,
  amenities: [...new Set([
    ...Object.entries(l.service_options ?? {}).filter(([, v]) => v === true).map(([k]) => SERVICE_OPTION[k]).filter((x): x is string => !!x),
    ...detectAmenities([...(l.extensions ?? []).flatMap((e) => Object.values(e ?? {}).flat()), ...(l.types ?? []), l.type ?? '', l.description ?? ''].join(' · ')),
  ])],
  priceLevel: l.price ? Math.min(4, (l.price.match(/[$€£₹]/g) ?? []).length) || undefined : undefined,
});

type Job = { title?: string; company_name?: string; location?: string; via?: string; description?: string; share_link?: string; apply_options?: { link?: string }[]; job_id?: string };
export interface FoundJob { title: string; company: string; location?: string; url?: string; via?: string; international: boolean }

/**
 * Google Jobs through SerpAPI: who is hiring for this kind of business in this place. One credit per page of 10 jobs.
 * Returns the jobs; the caller matches them to found businesses and can add hiring companies that were not on the map.
 */
export const searchGoogleJobs = async (apiKey: string, keyword: string, location: string, pages = 3): Promise<FoundJob[]> => {
  const jobs: FoundJob[] = [];
  let token: string | undefined;
  for (let i = 0; i < pages; i++) {
    const qs = new URLSearchParams({ engine: 'google_jobs', q: `${keyword} ${location}`, hl: 'en', api_key: apiKey, ...(token ? { next_page_token: token } : {}) });
    const r = await httpJson<{ jobs_results?: Job[]; serpapi_pagination?: { next_page_token?: string }; error?: string }>(`https://serpapi.com/search.json?${qs}`, { timeoutMs: 60_000 });
    if (!r.ok || r.data.error) {
      if (/hasn't returned any results/i.test(r.data?.error ?? '')) break;
      throw new LeadSourceError(`Google Jobs (SerpAPI): ${r.data?.error ?? `HTTP ${r.status}`}`, r.status >= 500 || r.status === 429);
    }
    for (const j of r.data.jobs_results ?? []) {
      if (!j.title || !j.company_name) continue;
      jobs.push({
        title: j.title, company: j.company_name, location: j.location, via: j.via, url: j.share_link ?? j.apply_options?.[0]?.link,
        international: INTERNATIONAL_RX.some((rx) => rx.test(j.description ?? '')),
      });
    }
    token = r.data.serpapi_pagination?.next_page_token;
    if (!token) break;
  }
  return jobs;
};

export const testSerpApiKey = async (apiKey: string) => {
  const r = await httpJson<{ account_email?: string; plan_searches_left?: number; total_searches_left?: number; error?: string }>(`https://serpapi.com/account.json?api_key=${encodeURIComponent(apiKey)}`);
  if (!r.ok || r.data.error) return { ok: false, message: `SerpAPI rejected the key: ${r.data.error ?? `HTTP ${r.status}`}` };
  return { ok: true, message: `SerpAPI key works (${r.data.total_searches_left ?? r.data.plan_searches_left ?? '?'} searches left)` };
};

export const serpApiSource: LeadSourceAdapter = {
  source: 'serpapi',
  search: async (p, creds) => {
    if (!creds?.apiKey) throw new LeadSourceError('SerpAPI key is not connected');
    const max = Math.min(p.maxResults, 120);
    const leads: FoundLead[] = [];
    for (let start = 0; leads.length < max; start += 20) {
      const qs = new URLSearchParams({ engine: 'google_maps', type: 'search', q: `${p.keyword} in ${p.location}`, start: String(start), api_key: creds.apiKey });
      const r = await httpJson<{ local_results?: Local[]; error?: string }>(`https://serpapi.com/search.json?${qs}`, { timeoutMs: 60_000 });
      if (!r.ok || r.data.error) {
        if (start > 0 && /hasn't returned any results/i.test(r.data.error ?? '')) break;
        throw new LeadSourceError(`SerpAPI: ${r.data.error ?? `HTTP ${r.status}`}`, r.status >= 500 || r.status === 429);
      }
      const page = r.data.local_results ?? [];
      leads.push(...page.filter((l) => l && typeof l.title === 'string' && l.title.trim()).map(serpLocalToLead));
      if (page.length < 20) break;
    }
    const first = leads.find((l) => l.location)?.location;
    return { leads: leads.slice(0, max), center: first ? { ...first, label: p.location } : undefined };
  },
};

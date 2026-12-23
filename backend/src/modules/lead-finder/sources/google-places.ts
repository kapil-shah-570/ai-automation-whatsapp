import { httpJson } from '../../../common/utils/http';
import { LeadSourceError, type FoundLead, type LeadSourceAdapter } from './types';
import { GOOGLE_PRICE, googleAmenities } from '../insights';

/**
 * Paid source: Google Places API (New), Text Search. Official Google data: name, address, phone, website, rating.
 * Needs a Google Cloud API key with "Places API (New)" enabled. Google returns at most 60 results per search (3 pages).
 */
const FIELDS = [
  'places.id', 'places.displayName', 'places.formattedAddress', 'places.addressComponents', 'places.nationalPhoneNumber', 'places.internationalPhoneNumber',
  'places.websiteUri', 'places.location', 'places.rating', 'places.userRatingCount', 'places.googleMapsUri', 'places.primaryTypeDisplayName', 'nextPageToken',
].join(',');
/** Service & amenity details. Asking for these moves the request to Google's "Enterprise + Atmosphere" price tier. */
const DETAIL_FIELDS = [
  'outdoorSeating', 'liveMusic', 'servesBeer', 'servesWine', 'servesCocktails', 'servesVegetarianFood', 'servesBreakfast', 'delivery', 'takeout', 'dineIn', 'reservable',
  'goodForChildren', 'menuForChildren', 'allowsDogs', 'goodForWatchingSports', 'parkingOptions', 'accessibilityOptions', 'priceLevel',
].map((f) => `places.${f}`).join(',');

type Place = {
  id: string; displayName?: { text: string }; formattedAddress?: string; nationalPhoneNumber?: string; internationalPhoneNumber?: string; websiteUri?: string;
  location?: { latitude: number; longitude: number }; rating?: number; userRatingCount?: number; googleMapsUri?: string; primaryTypeDisplayName?: { text: string };
  addressComponents?: { longText?: string; shortText?: string; types?: string[] }[];
  priceLevel?: string;
  [detail: string]: unknown;
};

/** One address part by type. Google leaves `types` out of some parts (seen in Nepal), so never assume it is there. */
const part = (p: Place, type: string, short = false) => {
  const c = p.addressComponents?.find((x) => Array.isArray(x?.types) && x.types.includes(type));
  return (short ? c?.shortText : c?.longText) || undefined;
};

export const placeToLead = (p: Place): FoundLead => ({
  sourceId: p.id,
  name: p.displayName?.text ?? 'Unnamed place',
  category: p.primaryTypeDisplayName?.text,
  address: {
    full: p.formattedAddress,
    street: [part(p, 'street_number'), part(p, 'route')].filter(Boolean).join(' ') || undefined,
    city: part(p, 'locality') ?? part(p, 'administrative_area_level_2'),
    postalCode: part(p, 'postal_code'),
    country: part(p, 'country', true),
  },
  phone: p.internationalPhoneNumber ?? p.nationalPhoneNumber,
  website: p.websiteUri,
  rating: p.rating,
  reviews: p.userRatingCount,
  location: p.location ? { lat: p.location.latitude, lng: p.location.longitude } : undefined,
  mapsUrl: p.googleMapsUri,
  amenities: googleAmenities(p),
  priceLevel: p.priceLevel ? GOOGLE_PRICE[p.priceLevel] : undefined,
});

export const testGooglePlacesKey = async (apiKey: string) => {
  const r = await httpJson('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': 'places.id' }, body: JSON.stringify({ textQuery: 'coffee in London', pageSize: 1 }),
  });
  return r.ok ? { ok: true, message: 'Google Places API key works' } : { ok: false, message: `Google rejected the key: ${(r.data as { error?: { message?: string } })?.error?.message ?? `HTTP ${r.status}`}` };
};

export const googlePlacesSource: LeadSourceAdapter = {
  source: 'google_places',
  search: async (p, creds) => {
    if (!creds?.apiKey) throw new LeadSourceError('Google Places API key is not connected');
    const leads: FoundLead[] = [];
    let pageToken: string | undefined;
    const max = Math.min(p.maxResults, 60);
    do {
      const r = await httpJson<{ places?: Place[]; nextPageToken?: string; error?: { message?: string; status?: string } }>('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': creds.apiKey, 'X-Goog-FieldMask': p.details ? `${FIELDS},${DETAIL_FIELDS}` : FIELDS },
        body: JSON.stringify({ textQuery: `${p.keyword} in ${p.location}`, pageSize: Math.min(20, max - leads.length), ...(pageToken ? { pageToken } : {}) }),
      });
      if (!r.ok) throw new LeadSourceError(`Google Places: ${r.data?.error?.message ?? `HTTP ${r.status}`}`, r.status >= 500 || r.status === 429);
      for (const place of r.data.places ?? []) {
        if (!place?.id) continue;
        try { leads.push(placeToLead(place)); } catch { /* skip a malformed place, keep the rest */ }
      }
      pageToken = r.data.nextPageToken;
    } while (pageToken && leads.length < max);
    const first = leads.find((l) => l.location)?.location;
    return { leads: leads.slice(0, max), center: first ? { ...first, label: p.location } : undefined };
  },
};

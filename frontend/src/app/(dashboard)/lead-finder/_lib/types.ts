export type LeadSourceKey = 'osm' | 'google_places' | 'serpapi';
export interface LeadSourceInfo { key: LeadSourceKey; label: string; free: boolean; maxResults: number; note: string; available: boolean }

export interface LeadSearch {
  _id: string; organizationId: string; keyword: string; location: string; radiusKm: number; source: LeadSourceKey; maxResults: number; enrich: boolean;
  checkHiring?: boolean; details?: boolean; checkJobs?: boolean;
  status: 'queued' | 'searching' | 'enriching' | 'done' | 'failed';
  progress: { found: number; enriched: number; toEnrich: number; jobs?: number; hiringCompanies?: number };
  center?: { lat: number; lng: number; label?: string };
  error?: string; createdAt: string; completedAt?: string;
  createdBy?: { _id: string; fullName: string } | null; mine?: boolean;
  counts?: { withEmail: number; withPhone: number; withWebsite: number; imported: number };
}

export interface Lead {
  _id: string; name: string; category?: string; source: LeadSourceKey;
  address?: { full?: string; street?: string; city?: string; postalCode?: string; country?: string };
  phone?: string; phones: string[]; email?: string; emails: string[]; website?: string; socials: Record<string, string>;
  rating?: number; reviews?: number; mapsUrl?: string; enrichError?: string; openingHours?: string;
  searchId?: { _id: string; keyword: string; location: string } | string; createdAt?: string;
  amenities?: string[]; priceLevel?: number;
  hiring?: { status: 'unknown' | 'hiring' | 'no_openings' | 'not_found'; international: boolean; signals: string[]; jobs: { title: string; url?: string; source: string }[]; careersUrl?: string };
  status: 'new' | 'imported' | 'duplicate' | 'skipped'; customerId?: string;
}

export const RUNNING = ['queued', 'searching', 'enriching'];
export const STATUS_LABEL: Record<LeadSearch['status'], string> = {
  queued: 'Waiting to start', searching: 'Searching the map…', enriching: 'Reading websites for emails…', done: 'Finished', failed: 'Failed',
};

export interface FacetValue { value: string; count: number }
export interface LeadFacets {
  categories: FacetValue[]; cities: FacetValue[]; sources: FacetValue[];
  amenities: (FacetValue & { label: string; group: string })[];
  hiring: FacetValue[];
  totals: { total: number; withEmail: number; withPhone: number; withWebsite: number; inContacts: number; hiring: number; hiringInternational: number; withAmenities: number };
}
export const BLANK = '__blank__';
export type Scope = 'mine' | 'all';

/** Table columns you can show or hide; each maps to the columns it puts in a download. */
export const COLUMNS: { key: string; label: string; export: string[] }[] = [
  { key: 'name', label: 'Business', export: ['name'] },
  { key: 'category', label: 'Category', export: ['category'] },
  { key: 'phone', label: 'Phone', export: ['phone', 'otherPhones'] },
  { key: 'email', label: 'Email', export: ['email', 'otherEmails'] },
  { key: 'website', label: 'Website', export: ['website'] },
  { key: 'address', label: 'Address', export: ['address', 'postalCode', 'country'] },
  { key: 'city', label: 'City', export: ['city'] },
  { key: 'rating', label: 'Rating & reviews', export: ['rating', 'reviews'] },
  { key: 'services', label: 'Services & amenities', export: ['amenities', 'priceLevel'] },
  { key: 'hiring', label: 'Hiring', export: ['hiringStatus', 'international', 'jobs', 'hiringSignals', 'careersUrl'] },
  { key: 'social', label: 'Social pages', export: ['facebook', 'instagram', 'linkedin', 'twitter', 'youtube', 'tiktok', 'whatsapp'] },
  { key: 'hours', label: 'Opening hours', export: ['openingHours'] },
  { key: 'map', label: 'Map link & position', export: ['mapsUrl', 'latitude', 'longitude'] },
  { key: 'search', label: 'Search', export: ['search'] },
  { key: 'source', label: 'Source', export: ['source'] },
  { key: 'status', label: 'Status', export: ['status', 'foundAt'] },
];
export const DEFAULT_COLUMNS = ['name', 'category', 'phone', 'email', 'website', 'city', 'rating', 'services', 'hiring', 'status'];
export const SOURCE_LABEL: Record<string, string> = { osm: 'Free map', google_places: 'Google', serpapi: 'SerpAPI' };
export const LEAD_STATUS_LABEL: Record<string, string> = { new: 'Not added yet', imported: 'Added to contacts', duplicate: 'Already a contact', skipped: 'Skipped (no phone/email)' };
export const HIRING_LABEL: Record<string, string> = {
  hiring: 'Hiring now', international: 'Hires internationally', no_openings: 'Careers page, no openings', not_found: 'No hiring info on website', unknown: 'Not checked (no website)',
};

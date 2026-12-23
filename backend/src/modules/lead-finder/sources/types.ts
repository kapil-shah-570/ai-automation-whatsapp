import type { LeadSource } from '../lead.model';

/** What every source returns; enrichment and import work on this shape. */
export interface FoundLead {
  sourceId: string;
  name: string;
  category?: string;
  address?: { full?: string; street?: string; city?: string; postalCode?: string; country?: string };
  phone?: string;
  email?: string;
  website?: string;
  socials?: Record<string, string>;
  rating?: number;
  reviews?: number;
  openingHours?: string;
  location?: { lat: number; lng: number };
  mapsUrl?: string;
  /** Services & amenities (keys from insights.AMENITIES). */
  amenities?: string[];
  /** 0 (free) … 4 (very expensive), when the source knows it. */
  priceLevel?: number;
}

export interface SearchParams { keyword: string; location: string; radiusKm: number; maxResults: number; /** Ask the source for service/amenity details (Google: a pricier field set). */ details?: boolean }
export interface SearchResult { leads: FoundLead[]; center?: { lat: number; lng: number; label?: string } }
export interface LeadSourceAdapter { source: LeadSource; search: (p: SearchParams, credentials?: Record<string, string>) => Promise<SearchResult> }

export class LeadSourceError extends Error {
  constructor(message: string, public retryable = false) { super(message); }
}

/** Identifies this platform to free public services (OpenStreetMap asks for a descriptive User-Agent). */
export const USER_AGENT = 'AutomateAI-LeadFinder/1.0 (business directory lookup)';

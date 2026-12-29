/** 95 → "1 h 35 min". */
export const hours = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim());
export const LEAD_SOURCES: Record<string, string> = { osm: 'Free map', google_places: 'Google Places', serpapi: 'SerpAPI' };
/** Display names for message kinds and channels. */
export const KIND_LABELS: Record<string, string> = { bulk: 'Bulk send', direct: 'Direct / chat', automation: 'Automation', ai: 'AI reply', system: 'System' };
export const CHANNEL_LABELS: Record<string, string> = { whatsapp: 'WhatsApp', email: 'Email' };

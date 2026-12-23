/**
 * Extra lead insights:
 * - services and amenities (swimming pool, bar, night club, spa, Wi-Fi, …), from map tags, Google place details and the business's own website;
 * - hiring signals: is the company hiring, and does it hire international people (visa sponsorship, relocation, overseas candidates).
 */

export interface Amenity { key: string; label: string; group: 'stay' | 'food' | 'leisure' | 'practical'; rx: RegExp }

/** Every amenity we recognise. `rx` is matched against website text (tags and scripts removed). */
export const AMENITIES: Amenity[] = [
  { key: 'pool', label: 'Swimming pool', group: 'leisure', rx: /swimming[- ]pool|infinity pool|rooftop pool|outdoor pool|indoor pool|plunge pool/i },
  { key: 'bar', label: 'Bar', group: 'food', rx: /\b(?:cocktail|lounge|rooftop|sports|wine|hotel) bar\b|\bbar\s*(?:&|and)\s*(?:grill|lounge|restaurant)|\bpub\b|\bbrewery\b|\btaproom\b/i },
  { key: 'nightclub', label: 'Night club', group: 'leisure', rx: /night ?club|\bdisco(?:theque)?\b|\bdj nights?\b|dance floor/i },
  { key: 'spa', label: 'Spa & massage', group: 'leisure', rx: /\bspa\b|massage|wellness cent(?:er|re)|ayurved/i },
  { key: 'gym', label: 'Gym / fitness', group: 'leisure', rx: /\bgym\b|fitness (?:cent(?:er|re)|room|studio)/i },
  { key: 'sauna', label: 'Sauna / jacuzzi', group: 'leisure', rx: /\bsauna\b|steam room|jacuzzi|hot tub/i },
  { key: 'casino', label: 'Casino', group: 'leisure', rx: /\bcasino\b/i },
  { key: 'live_music', label: 'Live music / karaoke', group: 'leisure', rx: /live (?:music|band|performance)|karaoke/i },
  { key: 'restaurant', label: 'Restaurant on site', group: 'food', rx: /(?:in-house|on-site|onsite|our) restaurant|multi-?cuisine restaurant|fine dining/i },
  { key: 'rooftop', label: 'Rooftop / terrace', group: 'food', rx: /rooftop|roof-top|terrace/i },
  { key: 'outdoor', label: 'Garden / outdoor seating', group: 'food', rx: /outdoor seating|garden (?:restaurant|seating|area)|\bpatio\b|al fresco/i },
  { key: 'breakfast', label: 'Breakfast', group: 'food', rx: /breakfast (?:included|buffet)|complimentary breakfast|free breakfast/i },
  { key: 'vegetarian', label: 'Vegetarian / vegan', group: 'food', rx: /vegetarian|\bvegan\b/i },
  { key: 'delivery', label: 'Delivery', group: 'food', rx: /home delivery|free delivery|we deliver|order online|online order/i },
  { key: 'takeaway', label: 'Takeaway', group: 'food', rx: /take ?-?away|takeout|take-out/i },
  { key: 'reservations', label: 'Takes reservations', group: 'food', rx: /book a table|table reservation|reserve (?:a|your) table/i },
  { key: 'room_service', label: 'Room service', group: 'stay', rx: /room service|24[- ]?hours? (?:room|in-room) service/i },
  { key: 'airport_transfer', label: 'Airport transfer', group: 'stay', rx: /airport (?:pick ?-?up|transfer|shuttle|drop)/i },
  { key: 'events', label: 'Conference / banquet / events', group: 'stay', rx: /conference (?:hall|room)|banquet|meeting room|event (?:hall|venue|space)|wedding venue/i },
  { key: 'laundry', label: 'Laundry', group: 'stay', rx: /laundry|dry cleaning/i },
  { key: 'wifi', label: 'Wi-Fi', group: 'practical', rx: /wi-?fi|wireless internet/i },
  { key: 'parking', label: 'Parking', group: 'practical', rx: /\bparking\b|car park/i },
  { key: 'ac', label: 'Air conditioning', group: 'practical', rx: /air[- ]?condition/i },
  { key: 'kids', label: 'Kids friendly', group: 'practical', rx: /kids? (?:club|menu|play)|children'?s (?:play|menu|pool)|play ?area|family[- ]friendly/i },
  { key: 'pets', label: 'Pet friendly', group: 'practical', rx: /pet[- ]friendly|pets? (?:allowed|welcome)|dogs? (?:allowed|welcome)/i },
  { key: 'accessible', label: 'Wheelchair access', group: 'practical', rx: /wheelchair/i },
  { key: 'ev_charging', label: 'EV charging', group: 'practical', rx: /ev charging|electric vehicle charging/i },
  { key: 'sports_tv', label: 'Sports on TV', group: 'leisure', rx: /live sports|sports screening|watch (?:the )?(?:match|game)/i },
];
export const AMENITY_KEYS = AMENITIES.map((a) => a.key);
export const AMENITY_LABEL: Record<string, string> = Object.fromEntries(AMENITIES.map((a) => [a.key, a.label]));

/** Visible text of a page: no scripts, styles, tags or repeated spaces. */
export const pageText = (html: string) => html
  .replace(/<(script|style|noscript|svg)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ');

export const detectAmenities = (text: string) => AMENITIES.filter((a) => a.rx.test(text)).map((a) => a.key);

/** OpenStreetMap tags → amenities. */
export const osmAmenities = (t: Record<string, string>) => {
  const yes = (k: string) => /^(yes|only|designated|wlan|free|customers)$/i.test(t[k] ?? '');
  const out = new Set<string>();
  if (yes('internet_access')) out.add('wifi');
  if (yes('wheelchair')) out.add('accessible');
  if (yes('outdoor_seating')) out.add('outdoor');
  if (yes('takeaway')) out.add('takeaway');
  if (yes('delivery')) out.add('delivery');
  if (yes('diet:vegetarian') || yes('diet:vegan')) out.add('vegetarian');
  if (yes('swimming_pool') || t.leisure === 'swimming_pool') out.add('pool');
  if (yes('bar') || t.amenity === 'bar' || t.amenity === 'pub' || t.amenity === 'biergarten') out.add('bar');
  if (t.amenity === 'nightclub') out.add('nightclub');
  if (t.amenity === 'casino') out.add('casino');
  if (yes('sauna') || t.leisure === 'sauna') out.add('sauna');
  if (t.leisure === 'spa' || yes('spa')) out.add('spa');
  if (t.leisure === 'fitness_centre' || yes('fitness_centre') || yes('gym')) out.add('gym');
  if (yes('air_conditioning')) out.add('ac');
  if (yes('parking') || t['parking'] === 'surface' || t['parking'] === 'underground') out.add('parking');
  if (yes('live_music')) out.add('live_music');
  if (yes('dog')) out.add('pets');
  if (yes('reservation') || t.reservation === 'recommended' || t.reservation === 'required') out.add('reservations');
  if (yes('breakfast')) out.add('breakfast');
  return [...out];
};

/** Google Places (New) place-detail booleans → amenities. */
export const googleAmenities = (p: Record<string, unknown>) => {
  const out = new Set<string>();
  const on = (k: string) => p[k] === true;
  if (on('outdoorSeating')) out.add('outdoor');
  if (on('liveMusic')) out.add('live_music');
  if (on('servesBeer') || on('servesWine') || on('servesCocktails')) out.add('bar');
  if (on('servesVegetarianFood')) out.add('vegetarian');
  if (on('servesBreakfast')) out.add('breakfast');
  if (on('delivery')) out.add('delivery');
  if (on('takeout')) out.add('takeaway');
  if (on('reservable')) out.add('reservations');
  if (on('goodForChildren') || on('menuForChildren')) out.add('kids');
  if (on('allowsDogs')) out.add('pets');
  if (on('goodForWatchingSports')) out.add('sports_tv');
  const parking = p.parkingOptions as Record<string, boolean> | undefined;
  if (parking && Object.values(parking).some((v) => v === true)) out.add('parking');
  const access = p.accessibilityOptions as Record<string, boolean> | undefined;
  if (access?.wheelchairAccessibleEntrance) out.add('accessible');
  return [...out];
};

export const GOOGLE_PRICE: Record<string, number> = { PRICE_LEVEL_FREE: 0, PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 4 };

// ---------- hiring ----------
export const HIRING_STATUSES = ['unknown', 'hiring', 'no_openings', 'not_found'] as const;
export type HiringStatus = (typeof HIRING_STATUSES)[number];
export interface Hiring { status: HiringStatus; international: boolean; signals: string[]; jobs: { title: string; url?: string; source: string }[]; careersUrl?: string; checkedAt?: Date }

/** Links worth following for jobs (path or link text). */
export const CAREERS_LINK = /career|\bjobs?\b|vacanc|recruit|hiring|join-?(?:us|our-?team)|work-?with-?us|opportunit|employment|openings/i;
/** Links worth following for services and amenities. */
export const FACILITIES_LINK = /facilit|amenit|services?\b|rooms?\b|accommodation|spa\b|dining|restaurant|experience|leisure|features/i;

const HIRING_RX = [
  /we(?:'re| are) hiring/i, /now hiring/i, /hiring now/i, /join our team/i, /current (?:openings|vacancies|opportunities)/i, /open (?:positions|roles|vacancies)/i,
  /job (?:openings|vacancies|opportunities)/i, /\bvacanc(?:y|ies)\b/i, /we are looking for/i, /is looking for (?:a|an|experienced)/i, /apply (?:now|today|for this)/i,
  /send (?:your|us your) (?:cv|resume)/i, /\brecruiting\b/i, /urgent(?:ly)? (?:required|hiring|requirement)/i, /walk-?in interview/i,
];
const NO_OPENINGS_RX = /no (?:current |open )?(?:openings|vacancies|positions)|not hiring|no jobs available|check back later/i;
/** Signs they hire people from other countries. */
export const INTERNATIONAL_RX = [
  /visa (?:sponsorship|sponsor|provided|support|assistance|processing)/i, /sponsor(?:ship)? (?:for )?(?:a )?(?:work )?visa/i, /\bwork (?:permit|visa)\b/i, /employment visa/i,
  /relocation (?:package|assistance|support|allowance|provided|bonus)/i, /international (?:candidates|applicants|hires|talent|recruitment|staff)/i,
  /overseas (?:candidates|applicants|recruitment|workers|employment|jobs)/i, /foreign (?:nationals|workers|candidates|applicants|staff)/i,
  /expat(?:riate)?s? (?:welcome|package|staff|candidates)/i, /all nationalities|any nationality|nationality:? (?:any|all|open)/i,
  /candidates from (?:nepal|india|abroad|any country|all over the world)/i, /(?:free|company provided) (?:visa|air ?ticket|flight|accommodation)/i,
  /accommodation (?:and|&) (?:food|transport)/i, /global mobility/i, /open to (?:international|global) (?:candidates|applicants)/i,
];
const ROLE_WORD = /\b(manager|engineer|developer(?! (?:documentation|portal|docs))|chef|cook|waiter|waitress|bartender|barista|receptionist|front office|driver|helper|technician|accountant|sales|executive|officer|nurse|caregiver|teacher|designer|cleaner|housekeep(?:er|ing)|security|guard|electrician|plumber|welder|mason|carpenter|operator|labou?rer|worker|supervisor|assistant|intern|analyst|consultant|marketing|cashier|steward|butler|therapist|trainer|foreman|fabricator|painter|scaffolder)s?\b/i;

/** Job titles from a careers page: short headings, list items and links that name a role. */
export const extractJobTitles = (html: string) => {
  const titles = new Set<string>();
  for (const m of html.matchAll(/<(h[1-5]|li|a|strong|td)\b[^>]*>([\s\S]{3,200}?)<\/\1>/gi)) {
    const t = pageText(m[2]!).trim();
    if (t.length >= 4 && t.length <= 70 && ROLE_WORD.test(t) && !/apply|read more|click|view all|learn more|privacy|cookie/i.test(t)) titles.add(t.replace(/\s*[-|:]\s*$/, ''));
    if (titles.size >= 12) break;
  }
  return [...titles];
};

const matches = (rxs: RegExp[], text: string) => rxs.map((rx) => text.match(rx)?.[0]).filter((x): x is string => !!x);

/** Hiring verdict from the pages read on a website. A careers page with listed roles counts as hiring. */
export const detectHiring = (pages: { url: string; html: string; careers: boolean }[]): Hiring => {
  const careers = pages.filter((p) => p.careers);
  const all = pages.map((p) => pageText(p.html)).join(' ');
  const careersText = careers.map((p) => pageText(p.html)).join(' ');
  const signals = [...new Set(matches(HIRING_RX, all).map((s) => s.toLowerCase()))];
  // Menu links show up on every page: anything also found on the non-careers pages is navigation, not a job.
  const nav = new Set(pages.filter((p) => !p.careers).flatMap((p) => extractJobTitles(p.html)).map((t) => t.toLowerCase()));
  const jobs = [...new Set(careers.flatMap((p) => extractJobTitles(p.html)))].filter((t) => !nav.has(t.toLowerCase()))
    .slice(0, 10).map((title) => ({ title, url: careers[0]?.url, source: 'website' }));
  const intl = [...new Set(matches(INTERNATIONAL_RX, careersText || all).map((s) => s.toLowerCase()))];
  // "There are no current openings" contains "current openings": a no-openings notice outweighs phrases, but not listed roles.
  const noOpenings = NO_OPENINGS_RX.test(careersText || all);
  const hiring = jobs.length >= 2 || (signals.length > 0 && !noOpenings);
  const status: HiringStatus = hiring ? 'hiring' : careers.length || noOpenings ? 'no_openings' : 'not_found';
  return { status, international: hiring && intl.length > 0, signals: hiring ? [...signals, ...intl].slice(0, 8) : [], jobs, careersUrl: careers[0]?.url, checkedAt: new Date() };
};

/** Loose company-name match between a job listing and a business ("Hotel Annapurna Pvt. Ltd." ~ "Hotel Annapurna"). */
export const sameCompany = (a: string, b: string) => {
  const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\b(pvt|private|ltd|limited|llc|inc|co|company|plc|gmbh|the)\b\.?/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  const x = norm(a); const y = norm(b);
  if (x.length < 4 || y.length < 4) return x === y && x.length > 0;
  return x === y || x.includes(y) || y.includes(x);
};

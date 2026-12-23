import { assertPublicUrl } from '../knowledge-base/extract';
import { publicFetchInit } from '../../common/utils/safe-net';
import { USER_AGENT } from './sources/types';
import { CAREERS_LINK, FACILITIES_LINK, detectAmenities, detectHiring, pageText, type Hiring } from './insights';

/**
 * Free enrichment: reads the business's own public website (home page, up to 2 contact/about pages, up to 2 careers pages
 * and 1 facilities page) and collects emails, phones, social links, services/amenities and hiring signals.
 * Polite by design: honours robots.txt, 10 s timeout, 1 MB per page, no private network addresses.
 */
const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 10_000;

const SOCIAL_PATTERNS: [string, RegExp][] = [
  ['facebook', /https?:\/\/(?:www\.|m\.)?facebook\.com\/(?!sharer|share|plugins|dialog|tr\b)[A-Za-z0-9_.\-/%?=]+/i],
  ['instagram', /https?:\/\/(?:www\.)?instagram\.com\/(?!p\/|explore)[A-Za-z0-9_.]+/i],
  ['linkedin', /https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(?:company|in|school)\/[A-Za-z0-9_\-%.]+/i],
  ['twitter', /https?:\/\/(?:www\.)?(?:twitter|x)\.com\/(?!intent|share|home)[A-Za-z0-9_]+/i],
  ['youtube', /https?:\/\/(?:www\.)?youtube\.com\/(?:@|channel\/|c\/|user\/)[A-Za-z0-9_\-.]+/i],
  ['tiktok', /https?:\/\/(?:www\.)?tiktok\.com\/@[A-Za-z0-9_.]+/i],
  ['whatsapp', /https?:\/\/(?:wa\.me|api\.whatsapp\.com\/send\?phone=)\/?[0-9+]+/i],
];
const EMAIL_RX = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}/g;
const JUNK_EMAIL = /\.(png|jpe?g|gif|svg|webp|css|js)$|@(example|domain|email|yourdomain|sentry|wixpress|sentry-next)\.|^(name|user|your|email|info@example)/i;
const CONTACT_LINK = /contact|kontakt|about|impressum|reach|get-in-touch|support|location/i;

const decode = (s: string) => s.replace(/&#64;|&commat;/gi, '@').replace(/&#46;|&period;/gi, '.').replace(/&amp;/g, '&').replace(/%40/g, '@');
/** "info [at] shop [dot] com" style spam protection. */
const deobfuscate = (s: string) => s.replace(/\s*[[(]\s*at\s*[\])]\s*/gi, '@').replace(/\s*[[(]\s*dot\s*[\])]\s*/gi, '.');

export const extractContacts = (html: string, pageUrl: string) => {
  const text = deobfuscate(decode(html));
  const emails = new Set<string>();
  for (const m of text.matchAll(/mailto:([^"'?>\s]+)/gi)) emails.add(decodeURIComponent(m[1]!).toLowerCase());
  for (const m of text.replace(/<[^>]+>/g, ' ').matchAll(EMAIL_RX)) emails.add(m[0].toLowerCase());
  const phones = new Set<string>();
  for (const m of text.matchAll(/tel:([+\d][\d\s().-]{5,20})/gi)) phones.add(m[1]!.replace(/[\s().-]/g, ''));
  const socials: Record<string, string> = {};
  for (const [k, rx] of SOCIAL_PATTERNS) { const m = text.match(rx); if (m) socials[k] = m[0].replace(/["'<>].*$/, ''); }
  const host = new URL(pageUrl).hostname.replace(/^www\./, '');
  const links = [...text.matchAll(/href=["']([^"'#]+)["']/gi)].map((m) => { try { return new URL(m[1]!, pageUrl); } catch { return null; } })
    .filter((u): u is URL => !!u && u.hostname.replace(/^www\./, '') === host && CONTACT_LINK.test(u.pathname));
  const valid = [...emails].filter((e) => !JUNK_EMAIL.test(e) && e.length <= 254);
  // Addresses on the business's own domain first: they are the most likely real contact.
  valid.sort((a, b) => Number(b.endsWith(`@${host}`)) - Number(a.endsWith(`@${host}`)));
  return { emails: valid.slice(0, 10), phones: [...phones].slice(0, 5), socials, contactPages: [...new Set(links.map((u) => u.toString()))] };
};

const robotsCache = new Map<string, { at: number; disallow: string[] }>();
/** Minimal robots.txt check for "User-agent: *" rules. Unreachable robots.txt = allowed. */
export const robotsAllows = async (url: URL) => {
  const key = url.origin;
  let entry = robotsCache.get(key);
  if (!entry || Date.now() - entry.at > 3600_000) {
    const disallow: string[] = [];
    try {
      const res = await fetch(`${url.origin}/robots.txt`, { ...publicFetchInit(), redirect: 'manual', signal: AbortSignal.timeout(5000), headers: { 'User-Agent': USER_AGENT } });
      if (res.ok) {
        let applies = false;
        for (const raw of (await res.text()).slice(0, 100_000).split(/\r?\n/)) {
          const line = raw.replace(/#.*/, '').trim();
          const [k, ...v] = line.split(':'); const val = v.join(':').trim();
          if (/^user-agent$/i.test(k ?? '')) applies = val === '*';
          else if (applies && /^disallow$/i.test(k ?? '') && val) disallow.push(val);
        }
      }
    } catch { /* allowed */ }
    entry = { at: Date.now(), disallow };
    robotsCache.set(key, entry);
  }
  return !entry.disallow.some((d) => url.pathname.startsWith(d));
};

const fetchPage = async (raw: string) => {
  let current = raw;
  for (let hop = 0; hop < 4; hop++) {
    const u = await assertPublicUrl(current);
    if (!(await robotsAllows(u))) return null;
    const res = await fetch(u, { ...publicFetchInit(), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' } });
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) { current = new URL(loc, current).toString(); continue; }
    if (!res.ok || !/text\/html|application\/xhtml/.test(res.headers.get('content-type') ?? '')) return null;
    const reader = res.body!.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      chunks.push(value);
      if (size > MAX_BYTES) { await reader.cancel(); break; }
    }
    return { html: Buffer.concat(chunks).toString('utf8'), url: current };
  }
  return null;
};

export const normalizeWebsite = (w?: string | null) => {
  if (!w) return undefined;
  const s = w.trim();
  try { return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).toString(); } catch { return undefined; }
};

/** Same-site links with their text, e.g. { url: "https://x.com/careers", text: "Join our team" }. */
export const siteLinks = (html: string, pageUrl: string) => {
  const host = new URL(pageUrl).hostname.replace(/^www\./, '');
  const out = new Map<string, string>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)) {
    let u: URL;
    try { u = new URL(m[1]!, pageUrl); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || u.hostname.replace(/^www\./, '') !== host || /\.(pdf|jpe?g|png|zip|docx?)$/i.test(u.pathname)) continue;
    u.hash = '';
    if (!out.has(u.toString())) out.set(u.toString(), pageText(m[2]!).trim().slice(0, 80));
  }
  return [...out].map(([url, text]) => ({ url, text }));
};

const pick = (links: { url: string; text: string }[], rx: RegExp, skip: Set<string>, n: number) =>
  links.filter((l) => !skip.has(l.url) && (rx.test(new URL(l.url).pathname) || rx.test(l.text))).slice(0, n).map((l) => l.url);

export interface EnrichResult { emails: string[]; phones: string[]; socials: Record<string, string>; amenities: string[]; hiring?: Hiring; error?: string }

/** Crawls one business website. Never throws: returns what it found plus an error note. */
export const enrichFromWebsite = async (website: string, opts: { hiring?: boolean; amenities?: boolean } = {}): Promise<EnrichResult> => {
  const out: EnrichResult = { emails: [], phones: [], socials: {}, amenities: [] };
  const start = normalizeWebsite(website);
  if (!start) return { ...out, error: 'Invalid website address' };
  try {
    const home = await fetchPage(start);
    if (!home) return { ...out, error: 'Website not reachable or blocks robots' };
    const read: { url: string; html: string; careers: boolean }[] = [{ url: home.url, html: home.html, careers: false }];
    const first = extractContacts(home.html, home.url);
    const contacts = [first];
    const seen = new Set([home.url, start]);
    for (const link of first.contactPages.slice(0, 2)) {
      seen.add(link);
      const p = await fetchPage(link).catch(() => null);
      if (p) { contacts.push(extractContacts(p.html, p.url)); read.push({ url: p.url, html: p.html, careers: false }); }
    }
    const links = siteLinks(home.html, home.url);
    if (opts.hiring) {
      let careerUrls = pick(links, CAREERS_LINK, seen, 2);
      if (!careerUrls.length) careerUrls = [new URL('/careers', home.url).toString()]; // the most common address, tried once
      for (const link of careerUrls) {
        seen.add(link);
        const p = await fetchPage(link).catch(() => null);
        if (p && p.url !== home.url) read.push({ url: p.url, html: p.html, careers: true }); // a redirect to the home page is not a careers page
      }
    }
    if (opts.amenities) {
      for (const link of pick(links, FACILITIES_LINK, seen, 1)) {
        const p = await fetchPage(link).catch(() => null);
        if (p) read.push({ url: p.url, html: p.html, careers: false });
      }
      out.amenities = detectAmenities(read.filter((r) => !r.careers).map((r) => pageText(r.html)).join(' '));
    }
    if (opts.hiring) out.hiring = detectHiring(read);
    out.emails = [...new Set(contacts.flatMap((p) => p.emails))].slice(0, 10);
    out.phones = [...new Set(contacts.flatMap((p) => p.phones))].slice(0, 5);
    out.socials = Object.assign({}, ...contacts.map((p) => p.socials).reverse());
  } catch (e) {
    out.error = (e as Error).message.slice(0, 200);
  }
  return out;
};

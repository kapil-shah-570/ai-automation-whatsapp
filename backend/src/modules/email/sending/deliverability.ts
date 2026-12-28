import dns from 'node:dns/promises';
import { hostByDomain } from '../providers/shared/mail-hosts';

/**
 * Inbox placement helpers: sender-domain DNS checks (SPF, DKIM, DMARC, MX), a spam-content check,
 * and per-sender daily caps with an automatic warm-up ramp. Nothing here sends mail.
 *
 * Background: since Feb 2024 Gmail and Yahoo require bulk senders (5,000+/day) to have SPF and DKIM,
 * a DMARC record, one-click unsubscribe and a spam-complaint rate under 0.3%. Sending from a free
 * mailbox domain (gmail.com, yahoo.com…) through another service fails DMARC and lands in spam.
 */

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';
export interface DeliverabilityCheck { key: string; label: string; status: CheckStatus; detail: string; fix?: string }

/** DNS lookups go through this object so tests can replace them. */
export const dnsResolver = {
  txt: async (name: string) => (await dns.resolveTxt(name)).map((parts) => parts.join('')),
  mx: async (name: string) => (await dns.resolveMx(name)).map((r) => r.exchange),
  cname: async (name: string) => dns.resolveCname(name),
};
const safe = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => { try { return await fn(); } catch { return fallback; } };

export const FREE_MAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.co.uk', 'ymail.com', 'hotmail.com', 'outlook.com', 'live.com', 'msn.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.net', 'mail.com', 'yandex.com', 'zohomail.com',
]);

interface SenderProfile { name: string; spf: string[]; dkimSelectors: string[]; spfOn?: (domain: string) => string; dkimNote?: string }
/** What each sending service needs in DNS. SPF fragments are matched inside the domain's SPF record. */
const profileFor = (provider: string, cfg: Record<string, unknown>): SenderProfile => {
  const host = String(cfg.host ?? cfg.smtpHost ?? '').toLowerCase();
  if (provider === 'resend') return { name: 'Resend', spf: ['amazonses.com'], dkimSelectors: ['resend'], spfOn: (d) => `send.${d}` };
  if (provider === 'ses') return { name: 'Amazon SES', spf: ['amazonses.com'], dkimSelectors: [], dkimNote: 'Amazon SES signs with three CNAME keys unique to your account. In the AWS console open Verified identities and check that DKIM shows "Successful".' };
  if (provider === 'gmail' || /gmail|google/.test(host)) return { name: 'Google Workspace', spf: ['_spf.google.com'], dkimSelectors: ['google'] };
  if (provider === 'microsoft' || /office365|outlook/.test(host)) return { name: 'Microsoft 365', spf: ['spf.protection.outlook.com'], dkimSelectors: ['selector1', 'selector2'] };
  if (/zoho/.test(host)) return { name: 'Zoho Mail', spf: ['zoho'], dkimSelectors: ['zmail', 'zoho', 'default'] };
  if (/hostinger/.test(host)) return { name: 'Hostinger', spf: ['hostinger'], dkimSelectors: ['hostingermail1', 'hostingermail2', 'hostingermail-a', 'hostingermail-b', 'hostingermail-c'] };
  if (/titan/.test(host)) return { name: 'Titan', spf: ['titan.email'], dkimSelectors: ['titan1', 'titan2', 'default'] };
  if (/sendgrid/.test(host)) return { name: 'SendGrid', spf: ['sendgrid.net'], dkimSelectors: ['s1', 's2'] };
  if (/mailgun/.test(host)) return { name: 'Mailgun', spf: ['mailgun.org'], dkimSelectors: ['k1', 'mx', 'smtp', 'pic', 'krs'] };
  if (/brevo|sendinblue/.test(host)) return { name: 'Brevo', spf: ['brevo.com', 'sendinblue.com'], dkimSelectors: ['mail', 'brevo1', 'brevo2'] };
  return { name: host || 'your email service', spf: [], dkimSelectors: ['default', 'dkim', 'mail', 'k1', 's1', 'selector1', 'google'] };
};

export const domainOf = (email: string) => email.split('@')[1]?.trim().toLowerCase() ?? '';

/** Checks the sender's domain DNS against what inbox providers require. */
export const checkSenderDomain = async (fromEmail: string, provider: string, cfg: Record<string, unknown> = {}) => {
  const domain = domainOf(fromEmail);
  const checks: DeliverabilityCheck[] = [];
  if (!domain) return { domain, checks: [{ key: 'address', label: 'Sender address', status: 'fail' as const, detail: 'The "send from" address is not valid.' }], overall: 'fail' as CheckStatus };
  const profile = profileFor(provider, cfg);

  if (FREE_MAIL_DOMAINS.has(domain)) {
    // Sending a gmail.com address through Google's own servers passes DMARC but is capped and not meant for bulk.
    const viaOwnServer = provider === 'gmail' || ((provider === 'smtp' || provider === 'mailbox') && hostByDomain(domain)?.smtp.values.host === String(cfg.host ?? cfg.smtpHost ?? '').toLowerCase());
    checks.push({
      key: 'own_domain', label: 'Your own domain', status: viaOwnServer ? 'warn' : 'fail',
      detail: viaOwnServer
        ? `@${domain} mailboxes are limited to a few hundred emails a day and are not meant for bulk sending.`
        : `Bulk email "from" @${domain} sent through ${profile.name} fails ${domain}'s DMARC policy and goes to spam or is rejected.`,
      fix: 'Send from an address on your own domain (for example hello@yourbusiness.com) and verify that domain with your sending service.',
    });
    return { domain, provider: profile.name, checks, overall: worst(checks) };
  }

  const spfHost = profile.spfOn?.(domain) ?? domain;
  const [txt, spfTxt, dmarcTxt, mx] = await Promise.all([
    safe(() => dnsResolver.txt(domain), [] as string[]),
    spfHost === domain ? Promise.resolve(null) : safe(() => dnsResolver.txt(spfHost), [] as string[]),
    safe(() => dnsResolver.txt(`_dmarc.${domain}`), [] as string[]),
    safe(() => dnsResolver.mx(domain), [] as string[]),
  ]);

  // SPF
  const spfRecords = (spfTxt ?? txt).filter((r) => /^v=spf1(\s|$)/i.test(r.trim()));
  if (!spfRecords.length) {
    checks.push({ key: 'spf', label: 'SPF', status: 'fail', detail: `No SPF record on ${spfHost}.`, fix: profile.spf.length ? `Add a TXT record on ${spfHost}: v=spf1 include:${profile.spf[0]!.includes('.') ? profile.spf[0] : `<${profile.name} SPF host>`} ~all` : `Add the SPF TXT record your email service gives you to ${spfHost}.` });
  } else if (spfRecords.length > 1) {
    checks.push({ key: 'spf', label: 'SPF', status: 'fail', detail: `${spfHost} has ${spfRecords.length} SPF records; receivers treat that as an error.`, fix: 'Merge them into one TXT record that starts with v=spf1.' });
  } else {
    const rec = spfRecords[0]!.toLowerCase();
    if (/\s\+all\b/.test(rec)) checks.push({ key: 'spf', label: 'SPF', status: 'fail', detail: 'SPF ends in "+all", which lets anyone send as you.', fix: 'Change "+all" to "~all".' });
    else if (profile.spf.length && !profile.spf.some((f) => rec.includes(f))) checks.push({ key: 'spf', label: 'SPF', status: 'warn', detail: `SPF exists but does not include ${profile.name}.`, fix: `Add include:${profile.spf[0]} to the SPF record on ${spfHost}.` });
    else checks.push({ key: 'spf', label: 'SPF', status: 'pass', detail: `SPF found on ${spfHost}.` });
  }

  // DKIM
  const selectors = [...new Set([String(cfg.dkimSelector ?? '').trim(), ...profile.dkimSelectors].filter(Boolean))];
  if (!selectors.length) {
    checks.push({ key: 'dkim', label: 'DKIM', status: 'info', detail: profile.dkimNote ?? 'DKIM cannot be checked automatically for this service.' });
  } else {
    let found: string | undefined;
    for (const sel of selectors) {
      const name = `${sel}._domainkey.${domain}`;
      const rec = await safe(() => dnsResolver.txt(name), [] as string[]);
      if (rec.some((r) => /v=DKIM1|k=rsa|p=/i.test(r))) { found = sel; break; }
      if ((await safe(() => dnsResolver.cname(name), [] as string[])).length) { found = sel; break; }
    }
    checks.push(found
      ? { key: 'dkim', label: 'DKIM', status: 'pass', detail: `DKIM key found (selector "${found}").` }
      : { key: 'dkim', label: 'DKIM', status: profile.dkimSelectors.length && profile.name !== 'your email service' ? 'fail' : 'warn', detail: `No DKIM key found${selectors.length ? ` for selector${selectors.length > 1 ? 's' : ''} ${selectors.slice(0, 4).join(', ')}` : ''}.`, fix: `Turn on DKIM signing in ${profile.name} and add the DNS record it shows. If your selector has another name, enter it under "More options" on the connection.` });
  }

  // DMARC
  const dmarc = dmarcTxt.find((r) => /^v=DMARC1/i.test(r.trim()));
  if (!dmarc) checks.push({ key: 'dmarc', label: 'DMARC', status: 'fail', detail: 'No DMARC record. Gmail and Yahoo require one from anyone sending 5,000+ emails a day.', fix: `Add a TXT record on _dmarc.${domain}: v=DMARC1; p=none; rua=mailto:dmarc@${domain}` });
  else {
    const p = /;\s*p=(\w+)/i.exec(dmarc)?.[1]?.toLowerCase() ?? 'none';
    checks.push(p === 'none'
      ? { key: 'dmarc', label: 'DMARC', status: 'warn', detail: 'DMARC is in monitoring mode (p=none). That meets the bulk-sender rules.', fix: 'Once reports show all your mail passes, change to p=quarantine for stronger protection and better trust.' }
      : { key: 'dmarc', label: 'DMARC', status: 'pass', detail: `DMARC policy p=${p}.` });
  }

  // MX (replies and bounce handling)
  checks.push(mx.length
    ? { key: 'mx', label: 'Can receive replies', status: 'pass', detail: `Mail server found (${mx[0]}).` }
    : { key: 'mx', label: 'Can receive replies', status: 'warn', detail: `${domain} has no MX record, so replies to your emails bounce. Some filters treat that as a spam signal.`, fix: 'Set up a mailbox for the domain, or set a "Replies go to" address on this connection.' });

  return { domain, provider: profile.name, checks, overall: worst(checks) };
};

const RANK: Record<CheckStatus, number> = { pass: 0, info: 0, warn: 1, fail: 2 };
const worst = (checks: DeliverabilityCheck[]): CheckStatus => checks.reduce<CheckStatus>((w, c) => (RANK[c.status] > RANK[w] ? c.status : w), 'pass');

// ---------------- Content check ----------------
export interface ContentIssue { severity: 'high' | 'medium' | 'low'; message: string; fix?: string }
const SPAM_PHRASES = [
  'act now', 'apply now', 'as seen on', 'buy now', 'cash bonus', 'click here', 'congratulations', 'dear friend', 'double your', 'earn money', 'extra income',
  'free money', 'free gift', 'get paid', 'guaranteed', 'increase sales', 'limited time only', 'lowest price', 'make money', 'miracle', 'no credit check',
  'no obligation', 'once in a lifetime', 'order now', 'risk-free', 'risk free', 'this is not spam', 'urgent', 'winner', 'you have been selected', 'you won',
  '100% free', '100% satisfied', 'casino', 'viagra', 'crypto giveaway', 'work from home', 'call now', 'special promotion', 'what are you waiting for',
];
const SHORTENERS = /\b(bit\.ly|tinyurl\.com|goo\.gl|t\.co|ow\.ly|is\.gd|buff\.ly|cutt\.ly|rebrand\.ly|shorturl\.at|rb\.gy|tiny\.cc)\//i;
const stripTags = (html: string) => html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&[a-z]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

/** Heuristic spam-filter check of subject and body. Advisory: it explains what to change, it never blocks sending. */
export const checkEmailContent = (input: { subject: string; html: string; text?: string; purpose?: 'marketing' | 'service' }) => {
  const issues: ContentIssue[] = [];
  const subject = input.subject.trim();
  const html = input.html ?? '';
  const text = (input.text?.trim() || stripTags(html));
  const all = `${subject} ${text}`.toLowerCase();

  if (!subject) issues.push({ severity: 'high', message: 'The subject line is empty.', fix: 'Write a short, specific subject.' });
  if (subject.length > 78) issues.push({ severity: 'low', message: `The subject is long (${subject.length} characters); phones cut it after about 40.`, fix: 'Keep it under 60 characters.' });
  const words = subject.split(/\s+/).filter((w) => /[A-Za-z]{3,}/.test(w));
  const caps = words.filter((w) => w === w.toUpperCase() && /[A-Z]/.test(w));
  if (words.length >= 2 && caps.length >= 2 && caps.length / words.length > 0.3) issues.push({ severity: 'medium', message: 'The subject uses a lot of CAPITAL LETTERS.', fix: 'Use normal sentence case.' });
  if ((subject.match(/!/g) ?? []).length > 1 || /[$€£₹]{2,}|!!|\?\?/.test(subject)) issues.push({ severity: 'medium', message: 'The subject has repeated "!", "?" or currency symbols.', fix: 'Use at most one exclamation mark.' });
  if (input.purpose !== 'service' && /^(re|fwd?):/i.test(subject)) issues.push({ severity: 'high', message: 'A promotional email starts with "Re:" or "Fwd:" although it is not a reply.', fix: 'Remove "Re:"/"Fwd:"; filters and people see it as deceptive.' });

  const found = SPAM_PHRASES.filter((p) => all.includes(p));
  if (found.length) issues.push({ severity: found.length >= 3 ? 'high' : 'medium', message: `Words that spam filters watch for: ${found.slice(0, 6).map((f) => `"${f}"`).join(', ')}.`, fix: 'Say the same thing in plain, specific words (what, price, until when).' });

  const links = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1]!.trim(), label: stripTags(m[2]!) }));
  const web = links.filter((l) => /^https?:/i.test(l.href));
  if (web.length > 15) issues.push({ severity: 'medium', message: `The email has ${web.length} links.`, fix: 'Keep it to a handful of links that matter.' });
  if (web.some((l) => SHORTENERS.test(l.href)) || SHORTENERS.test(text)) issues.push({ severity: 'high', message: 'It uses a link shortener (bit.ly, tinyurl…). Spammers use these to hide where links go.', fix: 'Use the full link to your own website.' });
  if (web.some((l) => /^https?:\/\/\d{1,3}(\.\d{1,3}){3}/.test(l.href))) issues.push({ severity: 'high', message: 'A link points to a bare IP address.', fix: 'Link to your domain name instead.' });
  if (web.some((l) => /^http:/i.test(l.href))) issues.push({ severity: 'low', message: 'Some links use http:// instead of https://.', fix: 'Use https:// links.' });
  // Only when the visible text is itself an address: "example.com" that really goes to "other.net".
  const sameSite = (a: string, b: string) => a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
  const mismatched = web.find((l) => {
    const shown = l.label.trim();
    if (!/^(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(shown)) return false;
    const a = hostOf(shown.startsWith('http') ? shown : `https://${shown}`);
    const b = hostOf(l.href);
    return !!a && !!b && !sameSite(a, b);
  });
  if (mismatched) issues.push({ severity: 'high', message: `A link shows "${mismatched.label.slice(0, 60)}" but goes somewhere else. That is a classic phishing sign.`, fix: 'Make the visible address match the real link, or use plain words like "View the menu".' });

  if (/<script\b|<form\b|<iframe\b|<object\b|<embed\b|javascript:/i.test(html)) issues.push({ severity: 'high', message: 'The email contains scripts, forms or embedded frames, which email filters block.', fix: 'Remove them and link to a web page instead.' });
  const images = (html.match(/<img\b/gi) ?? []).length;
  if (images && text.length < 200) issues.push({ severity: 'medium', message: 'The email is mostly images with little text. Filters cannot read images and many people have them turned off.', fix: 'Add a few sentences of real text alongside the images.' });
  if (images && (html.match(/<img\b(?![^>]*\balt\s*=)/gi) ?? []).length) issues.push({ severity: 'low', message: 'Some images have no alt text.', fix: 'Add a short description to each image.' });
  if (!images && text.length < 40) issues.push({ severity: 'medium', message: 'The message is very short.', fix: 'Very short bulk emails look automated; add a sentence or two.' });
  if (Buffer.byteLength(html) > 100 * 1024) issues.push({ severity: 'medium', message: `The email is ${Math.round(Buffer.byteLength(html) / 1024)} KB. Gmail cuts emails over 102 KB and hides the rest, including the unsubscribe link.`, fix: 'Shrink the HTML (remove unused styles, embedded images).' });
  if (input.purpose !== 'service' && !/\{\{\s*(firstName|fullName|name)\s*\}\}/.test(`${subject} ${html}`)) issues.push({ severity: 'low', message: 'The email is not personalised.', fix: 'Add {{firstName}} to the greeting; personal emails get more opens and fewer spam reports.' });

  const points = issues.reduce((s, i) => s + (i.severity === 'high' ? 4 : i.severity === 'medium' ? 2 : 0.5), 0);
  const level = issues.some((i) => i.severity === 'high') || points >= 6 ? 'risky' : points >= 2 ? 'check' : 'good';
  return { level, score: Math.max(0, Math.round(100 - points * 8)), issues };
};

// ---------------- Daily caps and warm-up ----------------
/** Daily sends per warm-up day. A new domain or address that jumps straight to thousands a day is the top cause of spam-foldering. */
export const WARMUP_SCHEDULE = [50, 100, 200, 350, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000, 6500, 8000, 10000, 13000, 16000, 20000, 25000, 32000, 40000, 50000];

/** Typical hard limits of mailbox services (used when the person has not set a limit). */
const mailboxDefaultLimit = (provider: string, cfg: Record<string, unknown>) => {
  const host = String(cfg.host ?? '').toLowerCase();
  const from = String(cfg.fromEmail ?? cfg.address ?? '').toLowerCase();
  if (provider !== 'smtp' && provider !== 'mailbox' && provider !== 'gmail' && provider !== 'microsoft') return null;
  if (provider === 'gmail' || /gmail|google/.test(host)) return from.endsWith('@gmail.com') || from.endsWith('@googlemail.com') ? { cap: 450, reason: 'Free Gmail accounts can send about 500 emails a day' } : { cap: 1800, reason: 'Google Workspace allows about 2,000 emails a day per user' };
  if (provider === 'microsoft' || /office365|outlook/.test(host)) return { cap: 9000, reason: 'Microsoft 365 allows 10,000 recipients a day per mailbox' };
  if (/yahoo|aol|yandex/.test(host)) return { cap: 450, reason: 'This mailbox service allows about 500 emails a day' };
  if (/mail\.me\.com/.test(host)) return { cap: 900, reason: 'iCloud Mail allows about 1,000 emails a day' };
  if (/hostinger|titan|zoho/.test(host)) return { cap: 900, reason: 'Business mailboxes at this host are limited to roughly 1,000 emails a day' };
  return null;
};

export const warmupDay = (startedAt: Date | string | undefined, now = new Date()) => {
  if (!startedAt) return 0;
  const start = new Date(startedAt);
  if (Number.isNaN(start.getTime())) return 0;
  return Math.max(0, Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())) / 86_400_000));
};

/** Today's sending cap for a sender account, or null for "no cap". The smallest of: set limit, warm-up step, mailbox host limit. */
export const dailyCapFor = (provider: string, cfg: Record<string, unknown>, now = new Date()): { cap: number | null; reason?: string; warmupDay?: number } => {
  const options: { cap: number; reason: string; warmupDay?: number }[] = [];
  const set = Number(cfg.dailyLimit);
  if (Number.isFinite(set) && set > 0) options.push({ cap: Math.floor(set), reason: 'Daily limit set on this connection' });
  const hourly = Number(cfg.hourlyLimit);
  if (Number.isFinite(hourly) && hourly > 0) options.push({ cap: Math.floor(hourly) * 24, reason: `Hourly limit of ${Math.floor(hourly)} set on this connection` });
  if (cfg.warmup === true || cfg.warmup === 'true') {
    const day = warmupDay(cfg.warmupStartedAt as string | undefined, now);
    if (day < WARMUP_SCHEDULE.length) options.push({ cap: WARMUP_SCHEDULE[day]!, reason: `Warm-up day ${day + 1} of ${WARMUP_SCHEDULE.length}`, warmupDay: day + 1 });
  }
  const host = mailboxDefaultLimit(provider, cfg);
  if (host && !(Number.isFinite(set) && set > 0)) options.push(host);
  if (!options.length) return { cap: null };
  return options.reduce((a, b) => (b.cap < a.cap ? b : a));
};

/** Days needed to send `count` emails at the cap, following the warm-up ramp. */
export const daysToSend = (count: number, provider: string, cfg: Record<string, unknown>, sentToday = 0, now = new Date()) => {
  let left = count;
  let days = 0;
  while (left > 0 && days < 120) {
    const day = new Date(now.getTime() + days * 86_400_000);
    const { cap } = dailyCapFor(provider, cfg, day);
    if (cap === null) return days + 1;
    left -= Math.max(0, cap - (days === 0 ? sentToday : 0));
    days++;
  }
  return days;
};

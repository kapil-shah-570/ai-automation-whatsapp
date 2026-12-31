import dns from 'node:dns/promises';
import { env } from '../../../config/env';
import { redis } from '../../../database/redis';
import { FREE_MAIL_DOMAINS } from '../sending/deliverability';

/**
 * What can be known about an email address without writing to it: typing mistakes, throw-away addresses and whether its
 * domain can receive email at all. Whether one mailbox exists is only certain after an email arrived or came back:
 * mail servers do not answer that question to strangers, and asking them in bulk gets a sender blocked.
 */
export type DomainResult = 'ok' | 'no_mx' | 'none' | 'unknown';

const TIMEOUT = { timeout: 3000, tries: 2 };
/** DNS lookups go through this object so tests can replace them. */
export const mailDns = {
  mx: async (domain: string) => (await new dns.Resolver(TIMEOUT).resolveMx(domain)).map((r) => r.exchange),
  a: async (domain: string) => new dns.Resolver(TIMEOUT).resolve4(domain).catch(() => new dns.Resolver(TIMEOUT).resolve6(domain)),
};
const codeOf = (err: unknown) => (err as { code?: string }).code ?? '';

let working = { at: 0, ok: false };
/** Before calling a domain dead: does looking up names work here at all? (No internet must not mark everyone as bad.) */
const dnsWorks = async () => {
  if (Date.now() - working.at > 30_000) working = { at: Date.now(), ok: await mailDns.mx('gmail.com').then((r) => r.length > 0, () => false) };
  return working.ok;
};

const lookUp = async (domain: string): Promise<DomainResult> => {
  try {
    const mx = await mailDns.mx(domain);
    // A single empty entry is how a domain says "I never receive email" (RFC 7505).
    if (mx.some((h) => h && h !== '.')) return 'ok';
    if (mx.length) return 'none';
  } catch (err) {
    if (codeOf(err) === 'ENOTFOUND') return (await dnsWorks()) ? 'none' : 'unknown';
    if (codeOf(err) !== 'ENODATA') return 'unknown';
  }
  try {
    return (await mailDns.a(domain)).length ? 'no_mx' : 'none';
  } catch (err) {
    return ['ENOTFOUND', 'ENODATA'].includes(codeOf(err)) && (await dnsWorks()) ? 'none' : 'unknown';
  }
};

/** Can this domain receive email? Remembered for a day (10 minutes when it could not be found out). */
export const checkDomain = async (domain: string): Promise<DomainResult> => {
  if (FREE_MAIL_DOMAINS.has(domain)) return 'ok';
  if (!env.EMAIL_CHECK_DNS) return 'unknown';
  const key = `mail-domain:${domain}`;
  const known = (await redis().get(key)) as DomainResult | null;
  if (known) return known;
  const result = await lookUp(domain);
  await redis().set(key, result, 'EX', result === 'unknown' ? 600 : 86_400);
  return result;
};

const TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmaul.com': 'gmail.com', 'ggmail.com': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmil.com': 'hotmail.com', 'hotmaill.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'homail.com': 'hotmail.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yhoo.com': 'yahoo.com', 'yhaoo.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yahoo.cm': 'yahoo.com',
  'outlok.com': 'outlook.com', 'outllook.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outlook.co': 'outlook.com', 'iclod.com': 'icloud.com', 'icloud.co': 'icloud.com', 'iclould.com': 'icloud.com',
};
/** The domain someone most likely meant, for well-known typing mistakes. */
export const likelyDomain = (domain: string) => TYPOS[domain] ?? (/\.(con|cmo|comm|ocm|vom|xom)$/.test(domain) ? likelyFix(domain.replace(/\.[a-z]+$/, '.com')) : undefined);
const likelyFix = (d: string) => TYPOS[d] ?? d;

const THROW_AWAY = new Set(['mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'maildrop.cc', 'dispostable.com', 'throwawaymail.com', 'fakeinbox.com', 'mintemail.com', 'moakt.com', 'tempail.com']);

export interface Verdict { status: 'verified' | 'ok' | 'risky' | 'bad' | 'unknown'; reason: string; suggestion?: string }

/** Judges an address nobody has proof about yet. */
export const judgeAddress = async (email: string): Promise<Verdict> => {
  const [local, domain] = email.trim().toLowerCase().split('@');
  if (!local || !domain || !/^[^\s@]+\.[a-z0-9-]{2,}$/.test(domain)) return { status: 'bad', reason: 'This is not a complete email address' };
  const fix = likelyDomain(domain);
  const suggestion = fix ? `${local}@${fix}` : undefined;
  if (THROW_AWAY.has(domain)) return { status: 'risky', reason: 'A throw-away address that people use only once' };
  const d = await checkDomain(domain);
  if (d === 'none') return { status: 'bad', reason: `${domain} does not exist or cannot receive emails`, suggestion };
  if (suggestion) return { status: 'risky', reason: 'Looks like a typing mistake', suggestion };
  if (d === 'no_mx') return { status: 'risky', reason: `${domain} has no mail server set up` };
  if (d === 'unknown') return { status: 'unknown', reason: 'Could not be checked yet' };
  return { status: 'ok', reason: 'Written correctly and the domain receives emails. Nothing has arrived there yet, so it is not proven.' };
};

/** The mail server said this person's address does not exist (not: refused as spam, or a problem with the sender). */
export const isBadRecipient = (answer?: string | null) =>
  !!answer && !/sender|authenticat|spam|policy|blocked/i.test(answer)
  && /\b5\.1\.(1|2|3|10)\b|user unknown|unknown user|no such (user|recipient|mailbox|address|person)|(recipient|mailbox|email account|address)[^.]{0,60}(does not|doesn't) exist|recipient (not found|unknown)/i.test(answer);

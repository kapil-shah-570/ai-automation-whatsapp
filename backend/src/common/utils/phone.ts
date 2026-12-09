import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

/** Normalize to E.164. Returns null if invalid. */
export const normalizePhone = (raw: unknown, defaultCountry?: string): string | null => {
  if (raw === undefined || raw === null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  const p = parsePhoneNumberFromString(s, (defaultCountry?.toUpperCase() as CountryCode) || undefined);
  if (!p || !p.isValid()) return null;
  return p.number;
};

/** WhatsApp uses E.164 without "+" */
export const toWaId = (e164: string) => e164.replace(/^\+/, '');

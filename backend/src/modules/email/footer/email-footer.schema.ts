import { z } from 'zod';
import { FOOTER_SOCIALS } from './email-footer';
import { hexColor } from '../../messaging/compose.schema';
import { LOGO_KEY } from './footer-logo';

const text = (max: number) => z.string().trim().max(max).default('');
/** "mysite.com" is saved as https://mysite.com. */
const link = (what: string) => z.string().trim().max(300).default('')
  .transform((v) => (!v || /^https?:\/\//i.test(v) ? v : `https://${v}`))
  .refine((v) => !v || /^https?:\/\/[^\s"'<>/]+\.[^\s"'<>]+$/i.test(v), `${what}: enter a full link, e.g. https://example.com`);
const social = <T>(field: (k: string) => T) => Object.fromEntries(FOOTER_SOCIALS.map((k) => [k, field(k)])) as Record<(typeof FOOTER_SOCIALS)[number], T>;

const look = {
  enabled: z.boolean().default(true),
  style: z.enum(['simple', 'branded']).default('simple'),
  align: z.enum(['left', 'center', 'right']).default('left'),
  showLogo: z.boolean().default(false),
  logo: z.union([z.literal(''), z.string().regex(LOGO_KEY)]).default(''),
  onReplies: z.boolean().default(true),
  name: text(120), tagline: text(200), phone: text(40), address: text(300), note: text(500),
};

export const footerSchema = z.object({
  ...look,
  color: hexColor.default(''), textColor: hexColor.default(''),
  whatsapp: text(40).refine((v) => !v || /^\d{7,15}$/.test(v.replace(/\D/g, '')), 'WhatsApp number: include the country code, e.g. +9779812345678'),
  email: z.union([z.literal(''), z.string().trim().email('Enter a correct email address')]).default(''),
  websites: z.array(link('Website')).max(20, 'Up to 20 websites').default([]).transform((l) => l.filter(Boolean)),
  social: z.object(social((k) => link(k[0]!.toUpperCase() + k.slice(1)))).prefault({}),
});

/** For the live preview while someone is still typing: half-written links are simply not shown yet. */
export const footerDraftSchema = z.object({
  ...look, color: text(20), textColor: text(20), whatsapp: text(40), email: text(200),
  websites: z.array(text(300).transform((v) => (!v || /^https?:\/\//i.test(v) ? v : `https://${v}`))).max(100).default([]),
  social: z.object(social(() => text(300).transform((v) => (!v || /^https?:\/\//i.test(v) ? v : `https://${v}`)))).prefault({}),
});

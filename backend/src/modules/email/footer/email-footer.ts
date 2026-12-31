import { BUILT_IN_FOOTER_STYLE, WRAP } from '../../../common/utils/rich-text';
import { isHexColor, luminance } from '../../../common/utils/color';
import { escapeHtml } from '../../../common/utils/template';

/**
 * The footer a business designs once and every email to customers carries. It is added at the moment of sending, never
 * saved into messages or templates: the inbox, chat learning and saved designs keep only the words people wrote, and
 * changing the footer changes every email from then on.
 */
export const FOOTER_SOCIALS = ['facebook', 'instagram', 'linkedin', 'youtube', 'tiktok', 'x'] as const;
const SOCIAL_LABEL: Record<(typeof FOOTER_SOCIALS)[number], string> = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube', tiktok: 'TikTok', x: 'X' };

export interface EmailFooter {
  enabled: boolean;
  /** "simple": small grey text under a thin line. "branded": logo and text on a band in the brand colour. */
  style: 'simple' | 'branded';
  /** Where the text goes. The logo takes the other side: text left = logo right, text right = logo left, center = logo on top. */
  align: 'left' | 'center' | 'right';
  /** Band / link colour; empty = the brand colour. */
  color: string;
  /** Colour of the words; empty = chosen to be easy to read. */
  textColor: string;
  showLogo: boolean;
  /** The footer's own uploaded logo (see footer-logo.ts); empty = the brand logo from Settings. */
  logo: string;
  /** Also under replies inside an email conversation. */
  onReplies: boolean;
  name: string; tagline: string; phone: string; whatsapp: string; email: string; websites: string[]; address: string; note: string;
  social: Partial<Record<(typeof FOOTER_SOCIALS)[number], string>>;
}
/** logoUrl: the picture to show (own or brand logo), with its size when known. */
export interface FooterBrand { color?: string; logoUrl?: string; logoSize?: { width: number; height: number } }

export interface FooterContext {
  marketing: boolean;
  /** The person's own unsubscribe link (or its placeholder in previews). */
  unsubscribeUrl: string;
}

const FONT = 'font-family:Arial,Helvetica,sans-serif';
const MARKETING_NOTE = 'You receive this email because you are a customer of ours.';
const safeLink = (u?: string) => (u && /^https?:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(u.trim()) ? u.trim() : undefined);
const digits = (s: string) => s.replace(/\D/g, '');
const shortUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

/** Black or white text, whichever is easier to read on a colour. */
export const textOn = (hex: string) => (luminance(hex) > 0.2 ? '#1a1a1a' : '#ffffff');

const socialLinks = (f: EmailFooter) => FOOTER_SOCIALS.map((k) => ({ label: SOCIAL_LABEL[k], url: safeLink(f.social?.[k]) })).filter((s): s is { label: string; url: string } => !!s.url);

/** False when nothing has been filled in: such a footer is not added. */
export const footerHasContent = (f: EmailFooter, brand: FooterBrand) =>
  [f.name, f.tagline, f.phone, f.whatsapp, f.email, ...f.websites, f.address, f.note].some((v) => !!v?.trim()) || socialLinks(f).length > 0 || (f.showLogo && !!safeLink(brand.logoUrl));

const sites = (f: EmailFooter) => f.websites.map(safeLink).filter((u): u is string => !!u);

const footerInner = (f: EmailFooter, brand: FooterBrand, ctx: FooterContext, unsubscribe: boolean) => {
  const color = isHexColor(f.color) ? f.color : isHexColor(brand.color) ? brand.color : '#1a5fd0';
  const branded = f.style === 'branded';
  const own = isHexColor(f.textColor) ? f.textColor : undefined;
  const text = own ?? (branded ? textOn(color) : '#666666');
  const strong = own ?? (branded ? text : '#222222');
  const linkColor = branded ? text : color;
  const a = (href: string, label: string) => `<a href="${escapeHtml(href)}" style="color:${linkColor};text-decoration:underline">${escapeHtml(label)}</a>`;
  const line = (html: string, style = '') => `<div style="margin:0 0 6px;${style}">${html}</div>`;
  const row = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' &nbsp;|&nbsp; ');
  const logo = f.showLogo ? safeLink(brand.logoUrl) : undefined;
  const contact = row([
    f.phone.trim() && a(`tel:${f.phone.replace(/[^\d+]/g, '')}`, f.phone.trim()),
    digits(f.whatsapp) && a(`https://wa.me/${digits(f.whatsapp)}`, 'WhatsApp'),
    f.email.trim() && a(`mailto:${f.email.trim()}`, f.email.trim()),
  ]);
  const note = f.note.trim() || (ctx.marketing ? MARKETING_NOTE : '');
  const small = [note && escapeHtml(note).replace(/\n/g, '<br>'), unsubscribe && a(ctx.unsubscribeUrl, 'Unsubscribe')].filter(Boolean).join(' &nbsp;|&nbsp; ');
  const words = [
    f.name.trim() && line(escapeHtml(f.name.trim()), `font-size:15px;font-weight:bold;color:${strong}`),
    f.tagline.trim() && line(escapeHtml(f.tagline.trim())),
    contact && line(contact),
    ...sites(f).map((s) => line(a(s, shortUrl(s)))),
    f.address.trim() && line(escapeHtml(f.address.trim()).replace(/\n/g, '<br>')),
    row(socialLinks(f).map((s) => a(s.url, s.label))) && line(row(socialLinks(f).map((s) => a(s.url, s.label)))),
    small && line(small, 'margin:10px 0 0;font-size:11px'),
  ].filter(Boolean).join('\n');
  const size = brand.logoSize;
  const img = logo && `<img src="${escapeHtml(logo)}" alt="${escapeHtml(f.name.trim() || 'Logo')}" ${size ? `width="${size.width}" height="${size.height}" style="width:${size.width}px;height:${size.height}px;` : 'height="48" style="height:48px;width:auto;max-width:140px;'}border:0">`;
  const font = `${FONT};font-size:13px;line-height:1.5;color:${text}`;
  // Two columns as a table: the only side-by-side layout Outlook, Gmail and phones all show the same way.
  const col = (side: 'left' | 'right', html: string, extra = '') => `<td valign="middle" align="${side}" style="${font};text-align:${side};${extra}">\n${html}\n</td>`;
  const html = !img ? words
    : f.align === 'center' || !words ? `${line(img, 'margin-bottom:10px')}\n${words}`
      : `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>${f.align === 'left' ? col('left', words) + col('right', img, 'padding-left:16px') : col('left', img, 'padding-right:16px') + col('right', words)}</tr></table>`;
  const look = `${font};text-align:${f.align};${branded ? `background:${color}` : 'border-top:1px solid #e3e3e3'}`;
  return { html, look };
};

/** Footer row the app's own branded design ends with. It is replaced, so an email never shows two footers. */
const BUILT_IN = new RegExp(`<tr><td style="${BUILT_IN_FOOTER_STYLE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}">((?:(?!</td>)[\\s\\S])*)</td></tr>(\\s*</table>\\s*</div>\\s*)$`);

/** Adds the footer to an email. Marketing emails always keep a working unsubscribe link (one, not two). */
export const addFooter = (mail: { html: string; text: string }, f: EmailFooter, brand: FooterBrand, ctx: FooterContext) => {
  const built = BUILT_IN.exec(mail.html);
  const rest = built ? mail.html.slice(0, built.index) : mail.html;
  const unsubscribe = (ctx.marketing || !!built?.[1]!.includes(ctx.unsubscribeUrl)) && !rest.includes(ctx.unsubscribeUrl) && !rest.includes(escapeHtml(ctx.unsubscribeUrl));
  const { html: inner, look } = footerInner(f, brand, ctx, unsubscribe);
  let html: string;
  if (built) html = `${rest}<tr><td style="padding:22px 32px;${look}">\n${inner}\n</td></tr>${built[2]}`;
  else {
    const block = `\n<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;margin-top:24px;${WRAP}"><tr><td style="padding:${f.style === 'branded' ? '20px 24px' : '16px 0 0'};${look}">\n${inner}\n</td></tr></table>`;
    // A complete HTML page keeps its closing tags last.
    const end = mail.html.search(/<\/body>(?![\s\S]*<\/body>)/i);
    html = end >= 0 ? `${mail.html.slice(0, end)}${block}\n${mail.html.slice(end)}` : `${mail.html}${block}`;
  }
  return { html, text: `${mail.text.trimEnd()}\n\n----------\n${footerText(f, ctx, unsubscribe || ctx.marketing)}` };
};

const footerText = (f: EmailFooter, ctx: FooterContext, unsubscribe: boolean) => [
  f.name.trim(), f.tagline.trim(), f.phone.trim(), digits(f.whatsapp) && `WhatsApp: https://wa.me/${digits(f.whatsapp)}`, f.email.trim(), ...sites(f), f.address.trim(),
  ...socialLinks(f).map((s) => `${s.label}: ${s.url}`), f.note.trim() || (ctx.marketing && MARKETING_NOTE), unsubscribe && `Unsubscribe: ${ctx.unsubscribeUrl}`,
].filter(Boolean).join('\n');

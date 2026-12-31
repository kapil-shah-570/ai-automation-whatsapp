/**
 * Light formatting for messages written by the AI or the team. One source text becomes a styled HTML email, a
 * plain-text email part, or WhatsApp formatting. Syntax:
 *   # Heading 1 / ## Heading 2 / ### Heading 3        **bold**   __italic__
 *   [label](https://link)   bare https:// links       [button: Book now](https://link)  → call-to-action button
 *   ![description](https://image.jpg)  → image        ---  → divider
 *   lines starting with "- " → bullet list, "1. " → numbered list, "> " → quote
 * WhatsApp's own marks also work everywhere: *bold*, _italic_, ~strikethrough~.
 */

import { isHexColor, luminance } from './color';

const URL_RE = /\bhttps?:\/\/[^\s<>()[\]"']+[^\s<>()[\]"'.,;:!?]/gi;
const MD_IMAGE = /!\[([^\]\n]{0,200})\]\((https?:\/\/[^\s)]+)\)/g;
const MD_LINK = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)/g;
const BUTTON_LABEL = /^\s*button\s*:\s*/i;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const hostOf = (u: string) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
// One mark on each side, touching the text, not inside a word: *bold*, _italic_, ~strike~.
const single = (m: string) => new RegExp(`(^|[^\\w${m}])\\${m}(?![\\s${m}])([^${m}\\n]*?[^\\s${m}])\\${m}(?![\\w${m}])`, 'g');
const SINGLE_BOLD = single('*');
const SINGLE_ITALIC = single('_');
const SINGLE_STRIKE = single('~');
/** Splits text into [not link, link, not link, …] so marks inside a link are never touched. */
const URL_PARTS = /(\bhttps?:\/\/[^\s<>()[\]"']+[^\s<>()[\]"'.,;:!?])/i;
const isDivider = (l: string) => /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l);

/** Website hosts mentioned in some texts (knowledge, trained answers, the brand website): the only ones a reply may link to. */
export const linkHosts = (texts: (string | null | undefined)[]) => {
  const hosts = new Set<string>();
  for (const t of texts) {
    if (!t) continue;
    for (const m of t.match(URL_RE) ?? []) { const h = hostOf(m); if (h) hosts.add(h); }
    // "www.shop.com" or a bare website setting without https://
    for (const m of t.match(/\bwww\.[a-z0-9.-]+\.[a-z]{2,}\b/gi) ?? []) hosts.add(m.toLowerCase().replace(/^www\./, ''));
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(t.trim())) hosts.add(t.trim().toLowerCase().replace(/^www\./, '').split('/')[0]!);
  }
  return hosts;
};

/**
 * Removes links and images that point to websites not in `allowed` (an AI must never invent a link): a link or
 * button keeps its label, a bare link or an image is dropped. Returns the cleaned text and what was removed.
 */
export const restrictLinks = (text: string, allowed: Set<string>, placeholder?: string) => {
  const removed: string[] = [];
  const ok = (u: string) => { const h = hostOf(u); const good = !!h && [...allowed].some((a) => h === a || h.endsWith(`.${a}`)); if (!good) removed.push(u); return good; };
  // With a placeholder (drafts a person reviews), an unknown link is swapped for it instead of removed.
  const out = text
    .replace(MD_IMAGE, (all, alt: string, url: string) => (ok(url) ? all : placeholder ? `![${alt}](${placeholder})` : ''))
    .replace(MD_LINK, (all, label: string, url: string, offset: number, whole: string) => (whole[offset - 1] === '!' || ok(url) ? all : placeholder ? `[${label}](${placeholder})` : label.replace(BUTTON_LABEL, '')))
    .replace(URL_RE, (url, offset: number, whole: string) => (whole.slice(Math.max(0, offset - 2), offset) === '](' || ok(url) ? url : placeholder ?? ''))
    .replace(/[ \t]+\n/g, '\n').replace(/\(\s*\)/g, '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n');
  return { text: out.trim(), removed };
};

export const hasLink = (text: string) => new RegExp(URL_RE.source, 'i').test(text);

/** The call-to-action buttons in a text, in order. */
export const buttonsIn = (text: string) =>
  [...text.matchAll(MD_LINK)].filter((m) => BUTTON_LABEL.test(m[1]!) && text[m.index! - 1] !== '!').map((m) => ({ label: m[1]!.replace(BUTTON_LABEL, '').trim(), url: m[2]! }));

/** WhatsApp formatting: *bold*, _italic_, tappable bare links, "•" bullets, "👉 Label: link" for buttons. */
export const toWhatsApp = (text: string) =>
  text
    .replace(MD_IMAGE, '')
    .replace(MD_LINK, (_all, label: string, url: string) => (BUTTON_LABEL.test(label) ? `👉 *${label.replace(BUTTON_LABEL, '').trim()}*: ${url}` : label.trim() === url ? url : `${label.trim()}: ${url}`))
    .replace(/\*\*([^*\n]+)\*\*/g, '*$1*')
    .replace(/__([^_\n]+)__/g, '_$1_')
    .replace(/~~([^~\n]+)~~/g, '~$1~')
    .replace(/^#{1,6}\s+(.+)$/gm, (_a, h: string) => `*${h.replace(/\*+/g, '').trim()}*`)
    .split('\n').map((l) => (isDivider(l) ? '━━━━━━━━━━' : l)).join('\n')
    .replace(/^[ \t]*[-*][ \t]+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * A WhatsApp reply with exactly one call-to-action button becomes a real tappable button (interactive cta_url
 * message, allowed inside the 24-hour service window). Otherwise null: send it as text.
 */
export const whatsAppCtaMessage = (text: string) => {
  const buttons = buttonsIn(text);
  if (buttons.length !== 1) return null;
  const b = buttons[0]!;
  const body = toWhatsApp(text.replace(MD_LINK, (all, label: string) => (BUTTON_LABEL.test(label) ? '' : all))).replace(/\n{3,}/g, '\n\n').trim();
  if (!body || body.length > 1024) return null;
  return { type: 'interactive' as const, interactive: { type: 'cta_url', body: { text: body }, action: { name: 'cta_url', parameters: { display_text: b.label.slice(0, 20), url: b.url } } } };
};

/** The plain-text part of an email: no markup, links written out as "label (link)". */
export const toPlainText = (text: string) =>
  text
    .replace(MD_IMAGE, '')
    .replace(MD_LINK, (_all, label: string, url: string) => (BUTTON_LABEL.test(label) ? `${label.replace(BUTTON_LABEL, '').trim()}: ${url}` : label.trim() === url ? url : `${label.trim()} (${url})`))
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/~~([^~\n]+)~~/g, '$1')
    .split(URL_PARTS).map((part, i) => (i % 2 ? part : part.replace(SINGLE_BOLD, '$1$2').replace(SINGLE_ITALIC, '$1$2').replace(SINGLE_STRIKE, '$1$2'))).join('')
    .replace(/^#{1,6}\s+/gm, '')
    .split('\n').map((l) => (isDivider(l) ? '----------' : l)).join('\n')
    .replace(/^[ \t]*[*][ \t]+/gm, '- ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export interface EmailLook {
  /** Brand colour for buttons, links and the banner (#rrggbb). */
  color?: string;
  /** Text on the banner and buttons, and the page behind the email. Not set: chosen to suit / light grey. */
  textColor?: string; background?: string;
  /** Business name and logo shown at the top; website shown at the bottom. */
  brandName?: string; logoUrl?: string; website?: string;
  /** A coloured banner at the top with a big title (marketing emails). */
  banner?: { title: string; subtitle?: string; imageUrl?: string };
  /** Small text at the very bottom (address, why they receive it). */
  footer?: string;
  /** Adds an "Unsubscribe" link ({{unsubscribeUrl}} is filled in per customer when sent). */
  unsubscribe?: boolean;
}

const safeColor = (c?: string) => (isHexColor(c) ? c : '#1a5fd0');

/** main: buttons and banner. on: text on them. link: links and titles on white, dark when the main colour is too light to read. */
interface Palette { main: string; on: string; link: string }
const palette = (color?: string, textColor?: string): Palette => {
  const main = safeColor(color);
  const light = luminance(main) > 0.4;
  return { main, on: isHexColor(textColor) ? textColor : light ? '#1a1a1a' : '#ffffff', link: light ? '#222222' : main };
};
const safeUrl = (u?: string) => (u && /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : undefined);

/** A button that looks right in Gmail, Outlook and Apple Mail (table based). */
const button = (label: string, url: string, p: Palette) =>
  `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 20px"><tr><td style="border-radius:6px;background:${p.main}"><a href="${url}" style="display:inline-block;padding:12px 26px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:${p.on};text-decoration:none;border-radius:6px">${label}</a></td></tr></table>`;

/** Inline formatting of one line of (already escaped) text: links and bold. */
const inline = (escaped: string, color: string) => {
  const links: string[] = [];
  const keep = (html: string) => `\uE000${links.push(html) - 1}\uE000`;
  const aStyle = `color:${color};text-decoration:underline`;
  let s = escaped.replace(/\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)/g, (_a, label: string, url: string) => keep(`<a href="${url}" style="${aStyle}">${label.replace(BUTTON_LABEL, '')}</a>`));
  s = s.replace(/\bhttps?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?]/gi, (url) => keep(`<a href="${url}" style="${aStyle}">${url.replace(/^https?:\/\//, '')}</a>`));
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_\n]+)__/g, '<em>$1</em>').replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
  // WhatsApp-style single marks: *bold*, _italic_, ~strike~ (not inside words, so snake_case and 2*3*4 stay as typed).
  s = s.replace(SINGLE_BOLD, '$1<strong>$2</strong>').replace(SINGLE_ITALIC, '$1<em>$2</em>').replace(SINGLE_STRIKE, '$1<s>$2</s>');
  return s.replace(/\uE000(\d+)\uE000/g, (_a, i: string) => links[Number(i)]!);
};

const H_STYLE: Record<number, string> = {
  1: 'margin:0 0 14px;font-size:26px;line-height:1.25;font-weight:bold;color:#111111',
  2: 'margin:24px 0 10px;font-size:20px;line-height:1.3;font-weight:bold;color:#111111',
  3: 'margin:18px 0 8px;font-size:17px;line-height:1.35;font-weight:bold;color:#222222',
};

/** One line that stands alone as a block: heading, divider, button or image. Null for normal text. */
const standalone = (line: string, p: Palette) => {
  const l = line.trim();
  if (isDivider(l)) return '<hr style="border:0;border-top:1px solid #e3e3e3;margin:24px 0">';
  const h = /^(#{1,3})\s+(.+)$/.exec(l);
  if (h) { const n = h[1]!.length; return `<h${n} style="${H_STYLE[n]}">${inline(escapeHtml(h[2]!), p.link)}</h${n}>`; }
  const b = /^\[\s*button\s*:\s*([^\]\n]{1,80})\]\((https?:\/\/[^\s)]+)\)$/i.exec(l);
  if (b) return button(escapeHtml(b[1]!.trim()), escapeHtml(b[2]!), p);
  const img = /^!\[([^\]\n]{0,200})\]\((https?:\/\/[^\s)]+)\)$/.exec(l);
  if (img) return `<img src="${escapeHtml(img[2]!)}" alt="${escapeHtml(img[1]!)}" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:6px;margin:4px 0 20px">`;
  return null;
};

const BULLET = /^\s*[-*•]\s+/;
const NUMBER = /^\s*\d+[.)]\s+/;
const QUOTE = /^\s*>\s?/;
type Run = { kind: 'p' | 'ul' | 'ol' | 'quote'; lines: string[] };

/**
 * The formatted content: paragraphs, headings, lists, buttons, images and dividers. All text is escaped first.
 * A list, heading or quote may follow a line of text directly (no empty line needed), as people usually type it.
 */
const contentHtml = (text: string, p: Palette) => {
  const color = p.link;
  const out: string[] = [];
  const emit = (r: Run) => {
    if (r.kind === 'p') out.push(`<p style="margin:0 0 16px">${r.lines.map((l) => inline(escapeHtml(l), color)).join('<br>')}</p>`);
    else if (r.kind === 'quote') out.push(`<blockquote style="margin:0 0 16px;padding:10px 16px;border-left:4px solid ${p.main};background:#f6f7f9;color:#444444">${r.lines.map((l) => inline(escapeHtml(l.replace(QUOTE, '')), color)).join('<br>')}</blockquote>`);
    else out.push(`<${r.kind} style="margin:0 0 16px;padding-left:22px">${r.lines.map((l) => `<li style="margin:0 0 6px">${inline(escapeHtml(l.replace(r.kind === 'ul' ? BULLET : NUMBER, '')), color)}</li>`).join('')}</${r.kind}>`);
  };
  for (const block of text.trim().replace(/\r\n/g, '\n').split(/\n{2,}/)) {
    let run: Run | null = null;
    const flush = () => { if (run) emit(run); run = null; };
    for (const raw of block.split('\n')) {
      const l = raw.trimEnd();
      if (!l.trim()) continue;
      const s = standalone(l, p);
      if (s) { flush(); out.push(s); continue; }
      const kind: Run['kind'] = BULLET.test(l) ? 'ul' : NUMBER.test(l) ? 'ol' : QUOTE.test(l) ? 'quote' : 'p';
      const cur = run as Run | null;
      // An indented line under a list item continues that item.
      if (kind === 'p' && cur && (cur.kind === 'ul' || cur.kind === 'ol') && /^\s/.test(l)) { cur.lines[cur.lines.length - 1] += ` ${l.trim()}`; continue; }
      if (cur && cur.kind === kind) { cur.lines.push(l); continue; }
      flush();
      run = { kind, lines: [l] };
    }
    flush();
  }
  return out.join('\n');
};

/** Long links and words break onto the next line instead of pushing the email off the right of a phone. */
export const WRAP = 'word-break:break-word;overflow-wrap:break-word';
const FONT = 'font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#222222';

/** Marks the footer of designed emails, also in saved templates: the business's own footer replaces it when sent. Do not change. */
export const BUILT_IN_FOOTER_STYLE = 'padding:16px 32px 22px;border-top:1px solid #eeeeee;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#777777;text-align:center';

/**
 * A professional HTML email from text with light formatting. Without `look` it is a clean letter (replies);
 * with `look` it is a designed email: logo, coloured banner, white card, footer (campaigns and templates).
 */
export const toEmailHtml = (text: string, look?: EmailLook) => {
  const p = palette(look?.color, look?.textColor);
  const body = contentHtml(text, p);
  if (!look) return `<div style="${FONT};max-width:600px;${WRAP}">\n${body}\n</div>`;
  const logo = safeUrl(look.logoUrl);
  const site = safeUrl(look.website) ?? (look.website && /^(www\.)?[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(look.website.trim()) ? `https://${look.website.trim()}` : undefined);
  const top = logo
    ? `<tr><td style="padding:20px 32px 8px;text-align:center"><img src="${escapeHtml(logo)}" alt="${escapeHtml(look.brandName ?? 'Logo')}" height="44" style="height:44px;width:auto;border:0"></td></tr>`
    : look.brandName ? `<tr><td style="padding:20px 32px 8px;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:bold;color:${p.link}">${escapeHtml(look.brandName)}</td></tr>` : '';
  const bannerImg = safeUrl(look.banner?.imageUrl);
  const banner = look.banner
    ? `<tr><td style="background:${p.main};padding:0;text-align:center;font-family:Arial,Helvetica,sans-serif">${bannerImg ? `<img src="${escapeHtml(bannerImg)}" alt="" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0">` : ''}<div style="padding:32px 32px 28px;color:${p.on}"><div style="font-size:28px;line-height:1.25;font-weight:bold">${inline(escapeHtml(look.banner.title), p.on)}</div>${look.banner.subtitle ? `<div style="margin-top:8px;font-size:16px;opacity:.92">${inline(escapeHtml(look.banner.subtitle), p.on)}</div>` : ''}</div></td></tr>`
    : '';
  const footer = [look.brandName ? `<strong>${escapeHtml(look.brandName)}</strong>` : '', site ? `<a href="${escapeHtml(site)}" style="color:#666666">${escapeHtml(site.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>` : '', look.footer ? escapeHtml(look.footer) : '', look.unsubscribe ? '<a href="{{unsubscribeUrl}}" style="color:#666666">Unsubscribe</a>' : ''].filter(Boolean).join(' · ');
  return `<div style="background:${isHexColor(look.background) ? look.background : '#f4f5f7'};padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;table-layout:fixed;${WRAP};margin:0 auto;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e6e8eb">
${top}
${banner}
<tr><td style="padding:28px 32px 12px;${FONT}">
${body}
</td></tr>
${footer ? `<tr><td style="${BUILT_IN_FOOTER_STYLE}">${footer}</td></tr>` : ''}
</table>
</div>`;
};

/** Hidden inbox preview text (shown after the subject line in Gmail, Outlook and Apple Mail). */
export const emailPreheader = (text: string) =>
  `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#ffffff">${escapeHtml(text)}</div>\n`;

/** A blog article as clean HTML (headings, paragraphs, lists, images, links, buttons), ready to paste into a website. */
export const toArticleHtml = (text: string, color?: string) => `<article style="${FONT};font-size:17px;line-height:1.7;max-width:720px">\n${contentHtml(text, palette(color))}\n</article>`;

/** The images in a text, in order. */
export const imagesIn = (text: string) => [...text.matchAll(MD_IMAGE)].map((m) => ({ alt: m[1]!, url: m[2]! }));

export type WhatsAppFromText =
  | { type: 'text'; text: string; previewUrl?: boolean }
  | { type: 'image'; media: { link: string; caption?: string } }
  | { type: 'interactive'; interactive: Record<string, unknown> };

/**
 * The best WhatsApp message for a formatted text, using only what WhatsApp supports:
 *  - one call-to-action button → a message with a real tap button (with the first image on top, if any);
 *  - an image → a picture with the text as its caption;
 *  - otherwise a text message (*bold*, _italic_, ~strike~, lists, quotes, tappable links).
 * Headings become bold lines and dividers a line of ━. `notes` explains anything WhatsApp cannot show.
 */
export const toWhatsAppMessage = (text: string): { message: WhatsAppFromText; notes: string[] } => {
  const notes: string[] = [];
  const images = imagesIn(text).filter((i) => /^https:\/\//i.test(i.url));
  const buttons = buttonsIn(text);
  const noImages = text.replace(MD_IMAGE, '');
  if (images.length > 1) notes.push('WhatsApp shows one picture per message: only the first image is sent.');
  if (buttons.length > 1) notes.push('WhatsApp allows one link button in a written message: the other buttons are sent as links in the text.');
  if (buttons.length === 1) {
    const cta = whatsAppCtaMessage(noImages);
    if (cta) {
      if (images[0]) (cta.interactive as Record<string, unknown>).header = { type: 'image', image: { link: images[0].url } };
      return { message: cta, notes };
    }
    notes.push('A message with a button can have at most 1,024 characters: it is sent as text with the link written out.');
  }
  const body = toWhatsApp(noImages);
  if (images[0]) {
    if (body.length <= 1024) return { message: { type: 'image', media: { link: images[0].url, ...(body ? { caption: body } : {}) } }, notes };
    notes.push('A picture caption can have at most 1,024 characters: the picture is left out. Shorten the text to send it with the picture.');
  }
  if (body.length > 4096) notes.push('WhatsApp messages can have at most 4,096 characters.');
  return { message: { type: 'text', text: body, previewUrl: hasLink(body) }, notes };
};

const decodeEntities = (s: string) =>
  s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_a, n: string) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&');

/**
 * Turns an existing HTML email into the easy formatting (best effort): headings, paragraphs, bold, italics,
 * links, buttons, images, lists and dividers are kept; layout tables and styles are dropped. Used to give old
 * templates the new design without losing their words.
 */
export const htmlToSource = (html: string) => {
  let s = html.replace(/\r\n/g, '\n')
    .replace(/<(script|style|head|title)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    // Hidden inbox-preview text is not part of the message.
    .replace(/<div[^>]*display\s*:\s*none[^>]*>[\s\S]*?<\/div>/gi, '');
  s = s.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    const alt = /\balt\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? '';
    return src && /^https?:\/\//i.test(src) ? `\n\n![${alt}](${src})\n\n` : '';
  });
  s = s.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_all, attrs: string, inner: string) => {
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1] ?? '';
    const label = decodeEntities(inner.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (/\{\{\s*unsubscribeUrl\s*\}\}/.test(href)) return label;
    if (!/^https?:\/\//i.test(href) || !label) return label;
    // A link styled as a block with padding and a background looks like a button.
    const isButton = /padding\s*:/i.test(attrs) && /(background|display\s*:\s*inline-block)/i.test(attrs);
    return isButton ? `\n\n[button: ${label}](${href})\n\n` : label === href.replace(/^https?:\/\//, '') ? href : `[${label}](${href})`;
  });
  s = s
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n\n')
    .replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n')
    .replace(/<h[3-6]\b[^>]*>([\s\S]*?)<\/h[3-6]>/gi, '\n\n### $1\n\n')
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '__$2__')
    .replace(/<hr\b[^>]*>/gi, '\n\n---\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_a, inner: string) => `\n\n${inner.replace(/<[^>]+>/g, '').trim().split('\n').map((l) => `> ${l.trim()}`).join('\n')}\n\n`);
  s = s.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_a, inner: string) => {
    let n = 0;
    return `\n\n${inner.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_b, li: string) => `${++n}. ${li.replace(/\s+/g, ' ').trim()}\n`)}\n\n`;
  });
  s = s.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_a, li: string) => `\n- ${li.replace(/\s+/g, ' ').trim()}`);
  s = s.replace(/<\/(p|div|td|tr|table|ul|ol|section|article|header|footer)>/gi, '\n\n').replace(/<[^>]+>/g, '');
  s = decodeEntities(s)
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n')
    .replace(/\*\*\s*\*\*/g, '').replace(/\n{3,}/g, '\n\n')
    // List items separated by blank lines belong to one list.
    .replace(/^(- .+)\n\n(?=- )/gm, '$1\n').replace(/^(- .+)\n\n(?=- )/gm, '$1\n');
  return s.trim();
};

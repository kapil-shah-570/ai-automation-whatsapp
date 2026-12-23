'use client';
import { useRef, useState, type ReactNode } from 'react';
import {
  Bold, Code, Heading1, Heading2, Heading3, Image as ImageIcon, Italic, Link2, List, ListOrdered, Minus, MousePointerClick, PenLine, Quote, Strikethrough, UserRound,
} from 'lucide-react';
import { Button, Input, Textarea } from '@/components/ui';
import { cn } from '@/lib/utils';

/**
 * email: full formatting (headings, images, buttons). whatsapp: what WhatsApp supports, plus a link button and a
 * picture (sent as a real tap button / picture). wa-template: only WhatsApp's own text formatting (templates).
 */
export type EditorKind = 'email' | 'whatsapp' | 'wa-template';

export interface Placeholder { label: string; value: string }

export const NAME_PLACEHOLDERS: Placeholder[] = [
  { label: 'First name', value: '{{customer.firstName|there}}' },
  { label: 'Full name', value: '{{customer.fullName|there}}' },
  { label: 'Company', value: '{{customer.companyName}}' },
];

interface Props {
  kind: EditorKind;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
  /** The business sign-off; adds a "Signature" button. */
  signature?: string;
  /** Placeholders filled in per person; defaults to first name, full name and company. Pass [] to hide. */
  placeholders?: Placeholder[];
  id?: string;
  'aria-describedby'?: string;
}

type Ask = { kind: 'link' | 'button' | 'image'; label: string; url: string } | null;

const MARK: Record<EditorKind, { bold: string; italic: string; strike: string }> = {
  email: { bold: '**', italic: '__', strike: '~~' },
  whatsapp: { bold: '*', italic: '_', strike: '~' },
  'wa-template': { bold: '*', italic: '_', strike: '~' },
};

/** A text box with a formatting toolbar. It writes simple marks (shown live in the preview), so it works the same for email and WhatsApp. */
export function FormatEditor({ kind, value, onChange, rows = 10, maxLength, placeholder, signature, placeholders = NAME_PLACEHOLDERS, id, ...aria }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const m = MARK[kind];

  /** Replaces the selection (or inserts at the cursor) and keeps the new text selected. */
  const apply = (fn: (sel: string, before: string, after: string) => { text: string; selStart: number; selEnd: number }) => {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const r = fn(value.slice(start, end), value.slice(0, start), value.slice(end));
    const next = value.slice(0, start) + r.text + value.slice(end);
    if (maxLength && next.length > maxLength) return;
    onChange(next);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + r.selStart, start + r.selEnd); });
  };

  const wrap = (mark: string, sample: string) => apply((sel) => {
    const inner = sel || sample;
    // Spaces just inside the marks break the formatting: keep them outside.
    const lead = inner.match(/^\s*/)![0]; const trail = inner.match(/\s*$/)![0];
    const core = inner.trim() || sample;
    return { text: `${lead}${mark}${core}${mark}${trail}`, selStart: lead.length + mark.length, selEnd: lead.length + mark.length + core.length };
  });

  /** Starts each selected line with a prefix ("- ", "1. ", "> ", "## "). */
  const lines = (prefix: (i: number) => string, sample: string) => apply((sel, before) => {
    const atLineStart = !before || before.endsWith('\n');
    const body = (sel || sample).split('\n').map((l, i) => `${prefix(i)}${l.replace(/^(#{1,3}\s+|[-*•]\s+|\d+[.)]\s+|>\s?)/, '')}`).join('\n');
    const text = `${atLineStart ? '' : '\n'}${body}`;
    return { text, selStart: text.length - body.length, selEnd: text.length };
  });

  /** Inserts a block on its own lines (button, image, divider, signature). */
  const block = (content: string) => apply((_sel, before, after) => {
    const pre = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const post = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : after ? '\n\n' : '';
    return { text: `${pre}${content}${post}`, selStart: pre.length, selEnd: pre.length + content.length };
  });

  const insert = (s: string) => apply((_sel, before) => { const sp = before && !/\s$/.test(before) ? ' ' : ''; return { text: `${sp}${s}`, selStart: sp.length + s.length, selEnd: sp.length + s.length }; });

  const submitAsk = () => {
    if (!ask) return;
    const url = ask.url.trim();
    const label = ask.label.trim();
    if (ask.kind === 'link') apply((sel) => { const t = `[${label || sel || url}](${url})`; return { text: t, selStart: 0, selEnd: t.length }; });
    if (ask.kind === 'button') block(`[button: ${label}](${url})`);
    if (ask.kind === 'image') block(`![${label}](${url})`);
    setAsk(null);
  };
  const askValid = !!ask && (ask.kind === 'link' ? /^https?:\/\/\S+$/.test(ask.url.trim()) : /^https:\/\/\S+$/.test(ask.url.trim())) && (ask.kind !== 'button' || !!ask.label.trim());

  const tools: { key: string; icon: ReactNode; label: string; show?: boolean }[] = [
    { key: 'b', icon: <Bold className="h-4 w-4" />, label: 'Bold (Ctrl+B): offers, prices, dates, key facts' },
    { key: 'i', icon: <Italic className="h-4 w-4" />, label: 'Italic (Ctrl+I)' },
    { key: 's', icon: <Strikethrough className="h-4 w-4" />, label: 'Strikethrough: old price' },
    { key: 'code', icon: <Code className="h-4 w-4" />, label: 'Monospace: codes, order numbers', show: kind !== 'email' },
    { key: 'h1', icon: <Heading1 className="h-4 w-4" />, label: 'Big heading (H1)', show: kind === 'email' },
    { key: 'h2', icon: <Heading2 className="h-4 w-4" />, label: 'Section heading (H2)', show: kind === 'email' },
    { key: 'h3', icon: <Heading3 className="h-4 w-4" />, label: 'Small heading (H3)', show: kind === 'email' },
    { key: 'ul', icon: <List className="h-4 w-4" />, label: 'Bullet list' },
    { key: 'ol', icon: <ListOrdered className="h-4 w-4" />, label: 'Numbered list' },
    { key: 'q', icon: <Quote className="h-4 w-4" />, label: 'Quote (a review or important note)' },
    { key: 'link', icon: <Link2 className="h-4 w-4" />, label: 'Link', show: kind !== 'wa-template' },
    { key: 'btn', icon: <MousePointerClick className="h-4 w-4" />, label: kind === 'whatsapp' ? 'Button (a real tap button in WhatsApp)' : 'Call-to-action button', show: kind !== 'wa-template' },
    { key: 'img', icon: <ImageIcon className="h-4 w-4" />, label: kind === 'whatsapp' ? 'Picture (sent with the message)' : 'Image or banner', show: kind !== 'wa-template' },
    { key: 'hr', icon: <Minus className="h-4 w-4" />, label: 'Divider line', show: kind !== 'wa-template' },
    { key: 'sig', icon: <PenLine className="h-4 w-4" />, label: 'Add your signature', show: !!signature && kind !== 'wa-template' },
  ];
  /** Runs a toolbar action (from a click, never while drawing the screen). */
  const run = (key: string) => {
    switch (key) {
      case 'b': wrap(m.bold, 'important'); break;
      case 'i': wrap(m.italic, 'text'); break;
      case 's': wrap(m.strike, 'old price'); break;
      case 'code': wrap('```', 'CODE123'); break;
      case 'h1': lines(() => '# ', 'Main heading'); break;
      case 'h2': lines(() => '## ', 'Section heading'); break;
      case 'h3': lines(() => '### ', 'Small heading'); break;
      case 'ul': lines(() => '- ', 'First point\nSecond point'); break;
      case 'ol': lines((i) => `${i + 1}. `, 'First step\nSecond step'); break;
      case 'q': lines(() => '> ', 'A happy customer said…'); break;
      case 'link': setAsk({ kind: 'link', label: '', url: 'https://' }); break;
      case 'btn': setAsk({ kind: 'button', label: '', url: 'https://' }); break;
      case 'img': setAsk({ kind: 'image', label: '', url: 'https://' }); break;
      case 'hr': block('---'); break;
      case 'sig': if (signature) block(signature); break;
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border border-default focus-within:ring-2 focus-within:ring-brand-500/40">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-default bg-surface-2 px-1.5 py-1" role="toolbar" aria-label="Formatting">
        {tools.filter((t) => t.show !== false).map((t) => (
          <button key={t.key} type="button" title={t.label} aria-label={t.label} onMouseDown={(e) => e.preventDefault()} onClick={() => run(t.key)}
            className={cn('inline-flex h-8 w-8 items-center justify-center rounded-md text-muted transition hover:bg-black/5 hover:text-default dark:hover:bg-white/10', ask?.kind === t.key && 'bg-black/5')}>
            {t.icon}
          </button>
        ))}
        {placeholders.length > 0 && (
          <span className="ml-auto flex flex-wrap items-center gap-1 pl-2">
            <UserRound className="h-3.5 w-3.5 text-muted" aria-hidden />
            {placeholders.map((p) => (
              <button key={p.value} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(p.value)} title={`Insert ${p.value}: filled in for each person`}
                className="rounded-md px-1.5 py-1 text-xs text-muted hover:bg-black/5 hover:text-default dark:hover:bg-white/10">{p.label}</button>
            ))}
          </span>
        )}
      </div>
      {ask && (
        <div className="flex flex-wrap items-center gap-2 border-b border-default bg-surface-2/60 p-2">
          <Input className="h-8 min-w-0 flex-1 basis-40 text-sm" autoFocus placeholder={ask.kind === 'image' ? 'Description (for people who cannot see images)' : ask.kind === 'button' ? 'Button text, e.g. Book now' : 'Link text (optional)'}
            value={ask.label} maxLength={ask.kind === 'button' ? (kind === 'whatsapp' ? 20 : 40) : 120} onChange={(e) => setAsk({ ...ask, label: e.target.value })} />
          <Input className="h-8 min-w-0 flex-[2] basis-56 text-sm" type="url" placeholder={ask.kind === 'image' ? 'https://… link to a JPG or PNG' : 'https://…'} value={ask.url}
            onChange={(e) => setAsk({ ...ask, url: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && askValid) { e.preventDefault(); submitAsk(); } }} />
          <Button size="sm" type="button" disabled={!askValid} onClick={submitAsk}>Add {ask.kind}</Button>
          <Button size="sm" type="button" variant="ghost" onClick={() => setAsk(null)}>Cancel</Button>
          {ask.kind !== 'link' && <p className="w-full text-xs text-muted">{ask.kind === 'image' ? 'Use a public https:// link to the picture (your website, or Google Drive “anyone with the link”).' : kind === 'whatsapp' ? 'WhatsApp shows one button under the message (up to 20 letters).' : 'A coloured button, e.g. Read more, Learn more, Contact us, Get started.'}</p>}
        </div>
      )}
      <Textarea ref={ref} id={id} {...aria} rows={rows} maxLength={maxLength} value={value} placeholder={placeholder}
        className="rounded-none border-0 font-[inherit] leading-relaxed shadow-none focus:ring-0"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (!(e.metaKey || e.ctrlKey)) return;
          if (e.key.toLowerCase() === 'b') { e.preventDefault(); wrap(m.bold, 'important'); }
          if (e.key.toLowerCase() === 'i') { e.preventDefault(); wrap(m.italic, 'text'); }
          if (e.key.toLowerCase() === 'k' && kind !== 'wa-template') { e.preventDefault(); setAsk({ kind: 'link', label: '', url: 'https://' }); }
        }} />
      {maxLength && <p className="border-t border-default px-3 py-1 text-right text-[11px] text-muted">{value.length.toLocaleString()} / {maxLength.toLocaleString()}</p>}
    </div>
  );
}

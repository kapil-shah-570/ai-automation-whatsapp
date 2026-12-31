'use client';
import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { toast } from '@/stores/toast-store';

export type EmailDesign = 'letter' | 'branded';

/** An email being written: in the editor (formatted text + design) or as raw HTML (older templates). */
export interface EmailDraft {
  subject: string;
  mode: 'write' | 'html';
  source: string;
  design: EmailDesign;
  banner: { title: string; subtitle: string; imageUrl: string };
  /** Own colours of a branded design; empty = the brand colour from Settings. */
  colors: { main: string; text: string; background: string };
  /** Inbox preview line shown after the subject. */
  preheader: string;
  html: string;
}

export const DEFAULT_EMAIL_TEXT = 'Hi {{customer.firstName|there}},\n\n';

export const emptyEmail = (over: Partial<EmailDraft> = {}): EmailDraft => ({
  subject: '', mode: 'write', source: DEFAULT_EMAIL_TEXT, design: 'letter', banner: { title: '', subtitle: '', imageUrl: '' }, colors: { main: '', text: '', background: '' }, preheader: '', html: '', ...over,
});

/** A saved template (or design) as a draft: editor templates open in the editor, HTML-only ones as HTML. */
export const draftFrom = (t: { subject: string; html: string; source?: string; design?: EmailDesign; banner?: { title?: string; subtitle?: string; imageUrl?: string }; colors?: { main?: string; text?: string; background?: string }; preheader?: string }): EmailDraft =>
  emptyEmail({
    subject: t.subject, html: t.html, mode: t.source?.trim() ? 'write' : 'html', source: t.source ?? '', design: t.design ?? 'letter',
    banner: { title: t.banner?.title ?? '', subtitle: t.banner?.subtitle ?? '', imageUrl: t.banner?.imageUrl ?? '' },
    colors: { main: t.colors?.main ?? '', text: t.colors?.text ?? '', background: t.colors?.background ?? '' }, preheader: t.preheader ?? '',
  });

/** What the server needs to make and send the email. Written emails are made into HTML on the server. */
export const emailContent = (d: EmailDraft) =>
  d.mode === 'write'
    ? { subject: d.subject.trim(), source: d.source, design: d.design, ...(d.design === 'branded' ? { colors: d.colors } : {}), preheader: d.preheader.trim(), banner: d.design === 'branded' && d.banner.title.trim() ? { title: d.banner.title.trim(), subtitle: d.banner.subtitle.trim(), imageUrl: d.banner.imageUrl.trim() } : undefined }
    : { subject: d.subject.trim(), html: d.html, source: '' };

export const emailHasBody = (d: EmailDraft) =>
  d.mode === 'write' ? d.source.replace(DEFAULT_EMAIL_TEXT.trim(), '').trim().length > 0 : d.html.trim().length > 0;

/** The business's sign-off, name and colour (Settings → Brand and AI). */
export const useComposeInfo = () =>
  useQuery({ queryKey: ['compose-info'], queryFn: () => api.get<{ brandName: string; website: string; color: string; hasLogo: boolean; signature: string }>('/messaging/compose-info'), staleTime: 5 * 60_000 });

const useDebounced = <T,>(value: T, ms = 350) => {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
};

export type WhatsAppMessage =
  | { type: 'text'; text: string; previewUrl?: boolean }
  | { type: 'image'; media: { link: string; caption?: string } }
  | { type: 'interactive'; interactive: { header?: { type: string; image?: { link: string } }; body: { text: string }; action: { parameters: { display_text: string; url: string } } } };

/** Live preview from the server: exactly what the WhatsApp message becomes when sent. */
export const useWhatsAppPreview = (text: string) => {
  const t = useDebounced(text);
  return useQuery({
    queryKey: ['format', 'whatsapp', t], enabled: !!t.trim(), placeholderData: keepPreviousData, retry: false,
    queryFn: () => api.post<{ message: WhatsAppMessage; notes: string[] }>('/messaging/format', { channel: 'whatsapp', text: t }),
  });
};

/** Live preview from the server: the exact HTML and plain text the email is sent as. */
export const useEmailPreview = (d: EmailDraft, purpose: 'marketing' | 'service' = 'marketing') => {
  const c = emailContent(d);
  const key = useDebounced(d.mode === 'write' ? JSON.stringify({ ...c, purpose }) : '');
  const q = useQuery({
    queryKey: ['format', 'email', key], enabled: !!key && d.source.trim().length > 0, placeholderData: keepPreviousData, retry: false,
    queryFn: () => { const b = JSON.parse(key) as ReturnType<typeof emailContent> & { purpose: string }; return api.post<{ html: string; text: string }>('/messaging/format', { channel: 'email', text: 'source' in b ? b.source : '', ...b }); },
  });
  return d.mode === 'html' ? { html: d.html, text: htmlToText(d.html), loading: false } : { html: q.data?.html ?? '', text: q.data?.text ?? '', loading: q.isFetching };
};

/** Readable text of an HTML email (for copying and the plain-text check). */
export const htmlToText = (html: string) => {
  if (typeof window === 'undefined' || !html) return '';
  const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '$&\n'), 'text/html');
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
};

/** Copies formatted content: pastes as rich text in Gmail/Outlook/Docs, and as plain text elsewhere. */
export const copyRich = async (html: string, text: string, what = 'Copied') => {
  try {
    if (html && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    } else await navigator.clipboard.writeText(text);
    toast.success(what);
  } catch {
    toast.error('Could not copy', 'Your browser blocked the clipboard. Select the text and copy it instead.');
  }
};

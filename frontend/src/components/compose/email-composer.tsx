'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Code2, LayoutTemplate, Palette, Wand2 } from 'lucide-react';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import { FooterNote, useWithFooter } from '@/components/email/footer';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { EmailTemplate } from '@/types/api';
import { DesignColors } from './design-colors';
import { draftFrom, emailHasBody, useComposeInfo, useEmailPreview, type EmailDraft } from './compose-api';
import { FormatEditor } from './format-editor';
import { EmailPreview } from './previews';

export interface EmailStarter { key: string; name: string; category: EmailTemplate['category']; subject: string; html: string; text: string; source: string; design: 'branded'; banner?: { title: string; subtitle?: string } }

interface Props {
  value: EmailDraft;
  onChange: (d: EmailDraft) => void;
  purpose?: 'marketing' | 'service';
  /** Gets the exact HTML and text being sent (for deliverability checks). */
  onRendered?: (r: { html: string; text: string }) => void;
  /** Offer ready-made designs, and also saved templates. */
  startFrom?: 'designs' | 'designs+templates' | false;
  /** Called when a design or template is picked (to fill a name or category). */
  onPicked?: (p: { name: string; category: EmailTemplate['category'] }) => void;
  /** "side": editor and preview next to each other on wide screens (modals). "stack": preview under the editor. */
  layout?: 'side' | 'stack';
}

/**
 * Writes a professional email: subject and inbox preview line, a simple letter or a branded design (logo, banner,
 * brand colour, footer), a formatting toolbar (headings, bold, links, lists, images, buttons, dividers, signature)
 * and a live preview of exactly what is sent. Older HTML templates can be edited as HTML or moved to the editor.
 */
export function EmailComposer({ value: d, onChange, purpose = 'marketing', onRendered, startFrom = 'designs', onPicked, layout = 'stack' }: Props) {
  const info = useComposeInfo();
  const preview = useEmailPreview(d, purpose);
  // What arrives: the written email plus the business footer. Only for showing and checking, never saved into the email.
  const shown = useWithFooter(preview, purpose);
  const set = (p: Partial<EmailDraft>) => onChange({ ...d, ...p });

  useEffect(() => { onRendered?.({ html: shown.html, text: shown.text }); }, [shown.html, shown.text]); // eslint-disable-line react-hooks/exhaustive-deps

  const starters = useQuery({ queryKey: ['email-template-starters'], queryFn: () => api.get<EmailStarter[]>('/email/templates/starters'), staleTime: 60_000, enabled: !!startFrom });
  const saved = useQuery({ queryKey: ['email-templates', 'pick'], queryFn: () => api.get<EmailTemplate[]>('/email/templates?limit=100'), enabled: startFrom === 'designs+templates' });
  const [picked, setPicked] = useState('');
  const pick = (key: string) => {
    if (!key) return;
    if (emailHasBody(d) && !window.confirm('Replace what you have written with this design?')) return;
    setPicked(key);
    const [kind, id] = key.split(':');
    const s = kind === 'design' ? starters.data?.find((x) => x.key === id) : saved.data?.find((x) => x._id === id);
    if (!s) return;
    // Colours already picked stay when trying another ready-made design.
    onChange(kind === 'design' ? { ...draftFrom(s), colors: d.colors } : draftFrom(s));
    onPicked?.({ name: s.name, category: s.category });
  };

  // HTML templates made before the editor: move their words into the editor (headings, bold, links, buttons and images are kept).
  const toEditor = useMutationToast(() => api.post<{ text: string }>('/messaging/html-to-text', { html: d.html }), {
    success: 'Moved to the easy editor', onSuccess: (r) => set({ mode: 'write', source: r.text, design: 'branded', banner: { ...d.banner, title: d.banner.title || d.subject.replace(/\{\{[^}]*\}\}/g, '').trim() } }),
  });

  const editor = (
    <div className="space-y-4">
      {startFrom && (
        <Field label="Start from" hint="Ready-made professional designs in your logo and colour. Replace the [square brackets] with your words.">
          <div className="flex gap-2">
            <LayoutTemplate className="mt-2.5 h-4 w-4 shrink-0 text-muted" />
            <Select value={picked} onChange={(e) => pick(e.target.value)}>
              <option value="">{starters.isLoading ? 'Loading designs…' : 'Choose a design or template…'}</option>
              {!!starters.data?.length && <optgroup label="Designs">{starters.data.map((s) => <option key={s.key} value={`design:${s.key}`}>{s.name}</option>)}</optgroup>}
              {!!saved.data?.length && <optgroup label="Your templates">{saved.data.map((t) => <option key={t._id} value={`tpl:${t._id}`}>{t.name}</option>)}</optgroup>}
            </Select>
          </div>
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Subject" required hint="Short and clear, with the main benefit. {{customer.firstName|there}} adds their name."><Input value={d.subject} maxLength={300} onChange={(e) => set({ subject: e.target.value })} placeholder="Our new winter collection is here" /></Field>
        <Field label="Inbox preview line" hint="Shown after the subject in the inbox. Leave empty to skip."><Input value={d.preheader} maxLength={150} onChange={(e) => set({ preheader: e.target.value })} placeholder="20% off until Friday" disabled={d.mode === 'html'} /></Field>
      </div>

      {d.mode === 'write' ? (
        <>
          <div>
            <p className="mb-1.5 text-sm font-medium">Look</p>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Email look">
              {([['letter', 'Simple letter', 'Clean and personal, like a normal email. Best for follow-ups and service emails.'], ['branded', 'Branded design', 'Your logo, a coloured banner, your own colours and footer. Best for offers and newsletters.']] as const).map(([k, title, sub]) => (
                <button key={k} type="button" role="radio" aria-checked={d.design === k} onClick={() => set({ design: k })}
                  className={cn('rounded-lg border p-3 text-left transition', d.design === k ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20' : 'border-default hover:bg-surface-2')}>
                  <span className="flex items-center gap-2 text-sm font-medium">{k === 'branded' && <Palette className="h-4 w-4" style={{ color: d.colors.main || info.data?.color }} />}{title}</span>
                  <span className="mt-0.5 block text-xs text-muted">{sub}</span>
                </button>
              ))}
            </div>
            {d.design === 'branded' && (
              <div className="mt-3 grid gap-3 rounded-lg border border-default p-3 sm:grid-cols-2">
                <Field label="Banner headline" hint="Big text on the coloured banner. Empty = no banner."><Input value={d.banner.title} maxLength={120} onChange={(e) => set({ banner: { ...d.banner, title: e.target.value } })} placeholder="Winter sale: 20% off" /></Field>
                <Field label="Banner sub-line"><Input value={d.banner.subtitle} maxLength={200} onChange={(e) => set({ banner: { ...d.banner, subtitle: e.target.value } })} placeholder="This week only, on every room" /></Field>
                <Field label="Banner picture (optional)" hint="A wide https:// picture shown on top of the banner." className="sm:col-span-2"><Input type="url" value={d.banner.imageUrl} maxLength={500} onChange={(e) => set({ banner: { ...d.banner, imageUrl: e.target.value } })} placeholder="https://…/banner.jpg" /></Field>
                <DesignColors value={d.colors} brandColor={info.data?.color ?? '#1a5fd0'} onChange={(colors) => set({ colors })} />
                {info.data && !info.data.hasLogo && <p className="text-xs text-muted sm:col-span-2">Tip: add your logo and brand colour in <Link href="/settings?tab=brand" className="text-brand-600 underline">Settings → Brand</Link>.</p>}
              </div>
            )}
          </div>
          <Field label="Message" required hint="Use the toolbar: headings, **bold** for key facts, lists, links, a button (Read more, Contact us…), images and dividers. Leave an empty line between paragraphs. Ctrl+B bold, Ctrl+I italic, Ctrl+K link.">
            <FormatEditor kind="email" value={d.source} onChange={(source) => set({ source })} rows={14} maxLength={100_000} signature={info.data?.signature} placeholder="Hi {{customer.firstName|there}}, …" />
          </Field>
        </>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-2 p-3 text-sm">
            <span className="flex items-center gap-2 text-muted"><Code2 className="h-4 w-4" /> This email is written in HTML.</span>
            <Button size="sm" variant="outline" type="button" loading={toEditor.isPending} disabled={!d.html.trim()} onClick={() => toEditor.mutate(undefined)}><Wand2 className="h-3.5 w-3.5" /> Use the easy editor and new design</Button>
          </div>
          <Field label="HTML" hint="Variables: {{customer.fullName}}, {{customer.companyName}}, {{unsubscribeUrl}}. Use | for a fallback value.">
            <Textarea rows={14} className="font-mono text-xs" value={d.html} onChange={(e) => set({ html: e.target.value })} />
          </Field>
        </div>
      )}
      {d.mode === 'write' && <button type="button" className="text-xs text-muted underline" onClick={() => { if (window.confirm('Switch to HTML? You will edit the code of this email, and the easy editor will not be used for it.')) set({ mode: 'html', html: preview.html }); }} disabled={!preview.html}>Edit as HTML instead</button>}
    </div>
  );

  const view = <><EmailPreview html={shown.html} text={shown.text} loading={preview.loading} subject={d.subject} preheader={d.mode === 'write' ? d.preheader : ''} /><FooterNote /></>;
  return <div className={cn('grid gap-6', layout === 'side' ? 'lg:grid-cols-2' : '')}>{editor}<div className={layout === 'side' ? 'lg:sticky lg:top-0 lg:self-start' : ''}>{view}</div></div>;
}

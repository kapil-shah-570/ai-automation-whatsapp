'use client';
import { WaText } from '@/components/compose/wa-text';
import { AlertTriangle, ExternalLink, Reply } from 'lucide-react';
import type { ContentVersion } from '@/types/api';

const isHtml = (s: string) => /<\/?(p|h[1-6]|ul|ol|a|div|table|article)\b/i.test(s);

/** WhatsApp formatting (*bold*, _italic_, ~strike~) shown as it will look on the phone. Text only: no HTML is injected. */
/** A WhatsApp message bubble: header, body, footer and buttons, like the customer sees it. */
function WhatsAppPreview({ v }: { v: ContentVersion }) {
  return (
    <div className="rounded-lg bg-[#e5ddd5] p-4 dark:bg-[#0b141a]">
      <div className="max-w-sm overflow-hidden rounded-lg bg-white shadow-sm dark:bg-[#202c33]">
        <div className="space-y-1.5 p-3 text-sm">
          {v.header && <p className="font-bold">{v.header}</p>}
          {v.body && <p className="whitespace-pre-wrap"><WaText text={v.body} /></p>}
          {v.footer && <p className="text-xs text-muted">{v.footer}</p>}
        </div>
        {!!v.buttons?.length && <div>{v.buttons.map((b, i) => (
          <div key={i} className="flex items-center border-t border-default justify-center gap-1.5 py-2 text-sm font-medium text-[#00a5f4]" title={b.url}>{b.type === 'URL' ? <ExternalLink className="h-3.5 w-3.5" /> : <Reply className="h-3.5 w-3.5" />}{b.text}</div>
        ))}</div>}
      </div>
    </div>
  );
}

export function VersionView({ v, type }: { v: ContentVersion; type?: string }) {
  const wa = type === 'whatsapp_message' || !!v.header || !!v.buttons?.length;
  return (
    <div className="space-y-3 text-sm">
      {v.subject && <p><span className="text-muted">Subject:</span> <b>{v.subject}</b></p>}
      {(v.metaDescription || v.slug) && <div className="rounded border border-default p-3 text-xs">
        <p className="mb-1 font-medium text-muted">Search result preview (SEO)</p>
        {v.slug && <p className="text-green-700 dark:text-green-400">/{v.slug}</p>}
        <p className="text-base text-[#1a0dab] dark:text-[#8ab4f8]">{v.title}</p>
        {v.metaDescription && <p className="text-muted">{v.metaDescription} <span className="opacity-70">({v.metaDescription.length} characters)</span></p>}
      </div>}
      {v.body && (isHtml(v.body)
        ? <iframe title="Preview" sandbox="" className={`${type === 'blog_post' ? 'h-[520px]' : 'h-[460px]'} w-full rounded border border-default bg-white`} srcDoc={v.body} />
        : wa ? <WhatsAppPreview v={v} /> : <p className="whitespace-pre-wrap rounded bg-surface-2 p-3">{v.body}</p>)}
      {v.cta && <p><span className="text-muted">CTA:</span> {v.cta}</p>}
      {!!v.variants?.length && <div><p className="mb-1 text-muted">Variants</p><ol className="list-decimal space-y-0.5 pl-5">{v.variants.map((x, i) => <li key={i}>{x}</li>)}</ol></div>}
      {!!v.outline?.length && <div><p className="mb-1 text-muted">Outline</p><ol className="list-decimal space-y-0.5 pl-5">{v.outline.map((x, i) => <li key={i}>{x}</li>)}</ol></div>}
      {!!v.hashtags?.length && <p className="text-brand-600">{type === 'blog_post' ? <><span className="text-muted">Keywords: </span>{v.hashtags.map((h) => h.replace(/^#/, '')).join(', ')}</> : v.hashtags.join(' ')}</p>}
      {v.notes && <p className="whitespace-pre-wrap text-xs text-muted">Notes: {v.notes}</p>}
      {!!v.warnings?.length && <div className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{v.warnings.map((w, i) => <p key={i} className="flex gap-1"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{w}</p>)}</div>}
    </div>
  );
}

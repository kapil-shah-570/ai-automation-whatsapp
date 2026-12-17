'use client';
import { AlertTriangle } from 'lucide-react';
import type { ContentVersion } from '@/types/api';

export function VersionView({ v }: { v: ContentVersion }) {
  return (
    <div className="space-y-3 text-sm">
      {v.subject && <p><span className="text-muted">Subject:</span> <b>{v.subject}</b></p>}
      {v.body && (/<\/?(p|h2|ul|a)\b/.test(v.body) ? <iframe title="Preview" sandbox="" className="h-72 w-full rounded border border-default bg-white" srcDoc={v.body} /> : <p className="whitespace-pre-wrap rounded bg-surface-2 p-3">{v.body}</p>)}
      {v.cta && <p><span className="text-muted">CTA:</span> {v.cta}</p>}
      {!!v.variants?.length && <div><p className="mb-1 text-muted">Variants</p><ol className="list-decimal space-y-0.5 pl-5">{v.variants.map((x, i) => <li key={i}>{x}</li>)}</ol></div>}
      {!!v.outline?.length && <div><p className="mb-1 text-muted">Outline</p><ol className="list-decimal space-y-0.5 pl-5">{v.outline.map((x, i) => <li key={i}>{x}</li>)}</ol></div>}
      {!!v.hashtags?.length && <p className="text-brand-600">{v.hashtags.join(' ')}</p>}
      {v.notes && <p className="text-xs text-muted">Notes: {v.notes}</p>}
      {!!v.warnings?.length && <div className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{v.warnings.map((w, i) => <p key={i} className="flex gap-1"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{w}</p>)}</div>}
    </div>
  );
}

'use client';
import { useState } from 'react';
import { ChevronDown, ExternalLink, ListChecks } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Numbered "how to get these details" guide with direct links. Open by default for new connections. */
export function SetupSteps({ steps, defaultOpen }: { steps: { text: string; url?: string }[]; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  if (!steps.length) return null;
  return (
    <div className="rounded-xl border border-default bg-surface-2/60">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium">
        <span className="flex items-center gap-2"><ListChecks className="h-4 w-4 text-brand-600" /> How to get these details</span>
        <ChevronDown className={cn('h-4 w-4 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <ol className="space-y-2 px-4 pb-4">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3 text-sm">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
              <span className="pt-0.5">
                {s.text}
                {s.url && <a href={s.url} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-0.5 whitespace-nowrap text-brand-600 hover:underline">Open <ExternalLink className="h-3 w-3" /></a>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MockFrame } from './mock-frame';

const LEADS = [
  { name: 'Lakeside Boutique Hotel', area: 'Pokhara', phone: true, email: true, tags: ['Pool', 'Bar'], picked: true },
  { name: 'Annapurna Treks & Tours', area: 'Pokhara', phone: true, email: true, tags: ['Hiring'], picked: true },
  { name: 'Fewa Garden Café', area: 'Pokhara', phone: true, email: false, tags: ['Outdoor seating'], picked: false },
  { name: 'Peace Valley Resort', area: 'Pokhara', phone: false, email: true, tags: ['Spa', 'Hiring abroad'], picked: true },
];

/** Lead Finder results with signals, ready to add to contacts. Sample data, not real businesses. */
export function LeadFinderMock() {
  return (
    <MockFrame title="Lead Finder" meta="24 found">
      <div className="flex items-center gap-2 border-b border-default px-4 py-2.5 text-[12px]">
        <span className="rounded-md border border-default bg-surface-2/60 px-2.5 py-1">hotel</span>
        <span className="text-muted">in</span>
        <span className="rounded-md border border-default bg-surface-2/60 px-2.5 py-1">Pokhara</span>
        <span className="ml-auto text-muted">Has email ▾</span>
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {LEADS.map((l) => (
          <li key={l.name} className="flex items-center gap-3 px-4 py-3">
            <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded border', l.picked ? 'border-[var(--text)] bg-ink text-paper' : 'border-default')}>{l.picked && <Check className="h-3 w-3" />}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">{l.name}</p>
              <p className="mt-1 flex flex-wrap gap-1">{l.tags.map((t) => <span key={t} className={cn('rounded px-1.5 py-0.5 text-[10px]', t.startsWith('Hiring') ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-surface-2 text-muted')}>{t}</span>)}</p>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted"><span className={l.phone ? '' : 'opacity-30'}>Tel</span> · <span className={l.email ? '' : 'opacity-30'}>Mail</span></span>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t border-default px-4 py-2.5 text-[12px]">
        <span className="text-muted">3 selected</span>
        <span className="rounded-full bg-ink px-3 py-1 text-[11px] font-medium text-paper">Add to contacts</span>
      </div>
    </MockFrame>
  );
}

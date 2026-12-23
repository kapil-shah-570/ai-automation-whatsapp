import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Small monospaced label above a heading, e.g. "02 — How it works". */
export function Kicker({ index, children, className, onBand }: { index?: string; children: ReactNode; className?: string; onBand?: boolean }) {
  return (
    <p className={cn('flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.16em]', onBand ? 'text-[var(--color-brand-300)]' : 'text-[var(--color-brand-700)] dark:text-[var(--color-brand-300)]', className)}>
      {index && <span className={onBand ? 'text-band-muted' : 'text-muted'}>{index}</span>}
      {index && <span aria-hidden className="h-px w-6 bg-current opacity-40" />}
      <span>{children}</span>
    </p>
  );
}

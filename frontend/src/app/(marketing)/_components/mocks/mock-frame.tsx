import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Frame around a product illustration: a title bar like the app's, and a soft shadow. Hidden from screen readers. */
export function MockFrame({ title, meta, children, className }: { title: string; meta?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div aria-hidden className={cn('overflow-hidden rounded-2xl border border-default bg-surface shadow-[0_1px_0_var(--border),0_30px_70px_-35px_rgb(0_0_0/0.35)]', className)}>
      <div className="flex items-center justify-between gap-3 border-b border-default px-4 py-2.5">
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{title}</span>
        {meta && <span className="font-mono text-[11px] text-muted">{meta}</span>}
      </div>
      {children}
    </div>
  );
}

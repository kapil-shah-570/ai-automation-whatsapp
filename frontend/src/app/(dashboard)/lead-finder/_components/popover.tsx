'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A button that opens a small panel below it; closes on outside click or Escape. */
export const Popover = ({ label, active, children, align = 'left', className }: { label: ReactNode; active?: boolean; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; className?: string }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className={cn('inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm transition', active ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' : 'border-default bg-surface hover:bg-surface-2')}>
        {label}<ChevronDown className="h-3.5 w-3.5 opacity-60" />
      </button>
      {open && (
        <div className={cn('absolute z-30 mt-1 min-w-56 rounded-lg border border-default bg-surface p-2 shadow-lg', align === 'right' ? 'right-0' : 'left-0', className)}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
};

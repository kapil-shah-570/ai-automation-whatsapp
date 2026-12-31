'use client';
import { cn } from '@/lib/utils';
export interface TabItem { key: string; label: string; count?: number }
export const Tabs = ({ items, value, onChange, className }: { items: TabItem[]; value: string; onChange: (k: string) => void; className?: string }) => (
  <div role="tablist" className={cn('flex gap-1 overflow-x-auto overflow-y-hidden border-b border-default', className)}>
    {items.map((t) => (
      <button
        key={t.key}
        role="tab"
        aria-selected={value === t.key}
        onClick={() => onChange(t.key)}
        className={cn('-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition', value === t.key ? 'border-brand-600 text-brand-600' : 'border-transparent text-muted hover:text-default')}
      >
        {t.label}{t.count !== undefined && <span className="ml-1.5 rounded-full bg-surface-2 px-1.5 text-xs">{t.count}</span>}
      </button>
    ))}
  </div>
);

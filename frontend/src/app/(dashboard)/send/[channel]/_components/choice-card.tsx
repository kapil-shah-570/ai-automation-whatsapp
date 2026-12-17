'use client';
import { cn } from '@/lib/utils';

export const ChoiceCard = ({ active, onClick, children, sub }: { active: boolean; onClick: () => void; children: React.ReactNode; sub?: string }) => (
  <button type="button" onClick={onClick} aria-pressed={active} className={cn('rounded-xl border-2 px-4 py-3 text-left transition', active ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/20' : 'border-default hover:border-brand-300')}>
    <span className="block text-sm font-medium">{children}</span>
    {sub && <span className="mt-0.5 block text-xs text-muted">{sub}</span>}
  </button>
);

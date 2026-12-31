import type { ReactNode } from 'react';
import { Badge } from '@/components/ui';
import type { Tone } from '@/components/ui/badge';
import { cn, formatNumber } from '@/lib/utils';

/** A number that opens its list when pressed. */
export const ChoiceCard = ({ label, tone, value, help, active, onClick }: { label: string; tone: Tone; value: number; help: ReactNode; active: boolean; onClick: () => void }) => (
  <button type="button" aria-pressed={active} onClick={onClick} className={cn('rounded-xl border p-4 text-left transition hover:bg-surface-2/60', active ? 'border-brand-600 ring-1 ring-brand-600' : 'border-default')}>
    <Badge tone={tone} className="!whitespace-normal">{label}</Badge>
    <span className="mt-2 block text-2xl font-semibold tabular-nums">{formatNumber(value)}</span>
    <span className="mt-1 block text-xs text-muted">{help}</span>
  </button>
);

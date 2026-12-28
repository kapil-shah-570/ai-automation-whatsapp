'use client';
import { useState } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { IntegrationPreset } from '@/types/api';

const FIRST = 8;
const GROUPS = [{ key: 'mailbox', title: 'Your mailbox' }, { key: 'service', title: 'Bulk email services' }] as const;

/** "Which provider do you use?" buttons that fill in technical settings automatically. */
export function PresetPicker({ presets, value, onChange }: { presets: IntegrationPreset[]; value: string; onChange: (key: string) => void }) {
  const [all, setAll] = useState(false);
  if (!presets.length) return null;
  const current = presets.find((p) => p.key === value);
  // Short list: the most used ones, "any other", and always the chosen one.
  const short = presets.filter((p, i) => i < FIRST || p.key === 'other' || p.key === value);
  const button = (p: IntegrationPreset) => (
    <button key={p.key} type="button" onClick={() => onChange(p.key)} aria-pressed={value === p.key}
      className={cn('rounded-lg border-2 px-3 py-2 text-left text-sm transition', value === p.key ? 'border-brand-600 bg-brand-50 font-medium dark:bg-brand-900/20' : 'border-default hover:border-brand-300')}>
      {p.label}
    </button>
  );
  const grid = 'grid grid-cols-2 gap-2 sm:grid-cols-3';
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Which provider do you use?</p>
      {all
        ? GROUPS.map((g) => {
          const items = presets.filter((p) => (p.group ?? 'mailbox') === g.key);
          return items.length ? <div key={g.key} className="space-y-1.5"><p className="text-xs text-muted">{g.title}</p><div className={grid}>{items.map(button)}</div></div> : null;
        })
        : <div className={grid}>{short.map(button)}</div>}
      {short.length < presets.length && (
        <button type="button" onClick={() => setAll((a) => !a)} aria-expanded={all} className="flex items-center gap-1 text-sm text-brand-600 hover:underline">
          {all ? 'Show fewer' : `Show all ${presets.length} providers`} <ChevronDown className={cn('h-4 w-4 transition', all && 'rotate-180')} />
        </button>
      )}
      {current?.note && <p className="flex gap-2 rounded-lg bg-brand-50 p-3 text-xs text-brand-900 dark:bg-brand-900/20 dark:text-brand-100"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{current.note}</p>}
    </div>
  );
}

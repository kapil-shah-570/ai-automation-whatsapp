'use client';
import { Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { IntegrationPreset } from '@/types/api';

/** "Which provider do you use?" buttons that fill in technical settings automatically. */
export function PresetPicker({ presets, value, onChange }: { presets: IntegrationPreset[]; value: string; onChange: (key: string) => void }) {
  if (!presets.length) return null;
  const current = presets.find((p) => p.key === value);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Which provider do you use?</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {presets.map((p) => (
          <button key={p.key} type="button" onClick={() => onChange(p.key)} aria-pressed={value === p.key}
            className={cn('rounded-lg border-2 px-3 py-2 text-left text-sm transition', value === p.key ? 'border-brand-600 bg-brand-50 font-medium dark:bg-brand-900/20' : 'border-default hover:border-brand-300')}>
            {p.label}
          </button>
        ))}
      </div>
      {current?.note && <p className="flex gap-2 rounded-lg bg-brand-50 p-3 text-xs text-brand-900 dark:bg-brand-900/20 dark:text-brand-100"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{current.note}</p>}
    </div>
  );
}

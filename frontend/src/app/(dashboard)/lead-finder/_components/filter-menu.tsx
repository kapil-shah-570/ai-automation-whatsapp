'use client';
import { useState } from 'react';
import { Input } from '@/components/ui';
import { formatNumber } from '@/lib/utils';
import { Popover } from './popover';

export interface Option { value: string; label: string; count?: number }

/** Excel-style column filter: tick the values to keep, with counts, a search box, select all and clear. */
export const FilterMenu = ({ label, options, selected, onChange, searchable, hint }: { label: string; options: Option[]; selected: string[]; onChange: (v: string[]) => void; searchable?: boolean; hint?: string }) => {
  const [q, setQ] = useState('');
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())) : options;
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  return (
    <Popover active={selected.length > 0} label={<>{label}{selected.length > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-xs text-white">{selected.length}</span>}</>}>
      {() => (
        <div className="w-64">
          {hint && <p className="mb-2 px-1 text-xs text-muted">{hint}</p>}
          {(searchable ?? options.length > 8) && <Input autoFocus className="mb-2 h-8" placeholder={`Search ${label.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />}
          <div className="mb-1 flex justify-between px-1 text-xs">
            <button type="button" className="text-brand-600 hover:underline" onClick={() => onChange([...new Set([...selected, ...shown.map((o) => o.value)])])}>Select all{q && ' shown'}</button>
            <button type="button" className="text-muted hover:underline" onClick={() => onChange([])}>Clear</button>
          </div>
          <ul className="max-h-72 overflow-auto">
            {shown.length === 0 && <li className="px-2 py-3 text-center text-xs text-muted">Nothing to choose</li>}
            {shown.map((o) => (
              <li key={o.value}>
                <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-surface-2">
                  <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} />
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.count !== undefined && <span className="text-xs text-muted tabular-nums">{formatNumber(o.count)}</span>}
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Popover>
  );
};

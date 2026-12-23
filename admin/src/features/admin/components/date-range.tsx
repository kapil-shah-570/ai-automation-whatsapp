'use client';
import { Input, Select } from '@/components/ui';

/** YYYY-MM-DD in the browser's time zone. */
export const isoDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const shift = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return isoDay(d); };

export const PRESETS: { key: string; label: string; range: () => { from: string; to: string } }[] = [
  { key: 'today', label: 'Today', range: () => ({ from: shift(0), to: shift(0) }) },
  { key: 'yesterday', label: 'Yesterday', range: () => ({ from: shift(1), to: shift(1) }) },
  { key: '7d', label: 'Last 7 days', range: () => ({ from: shift(6), to: shift(0) }) },
  { key: '30d', label: 'Last 30 days', range: () => ({ from: shift(29), to: shift(0) }) },
  { key: 'month', label: 'This month', range: () => { const d = new Date(); return { from: isoDay(new Date(d.getFullYear(), d.getMonth(), 1)), to: shift(0) }; } },
  { key: 'last-month', label: 'Last month', range: () => { const d = new Date(); return { from: isoDay(new Date(d.getFullYear(), d.getMonth() - 1, 1)), to: isoDay(new Date(d.getFullYear(), d.getMonth(), 0)) }; } },
  { key: '90d', label: 'Last 90 days', range: () => ({ from: shift(89), to: shift(0) }) },
  { key: 'year', label: 'This year', range: () => ({ from: `${new Date().getFullYear()}-01-01`, to: shift(0) }) },
  { key: '365d', label: 'Last 12 months', range: () => ({ from: shift(364), to: shift(0) }) },
];

export interface DateRangeValue { preset: string; from: string; to: string }
export const defaultRange = (preset = '30d'): DateRangeValue => ({ preset, ...PRESETS.find((p) => p.key === preset)!.range() });

/** Preset periods plus custom From / To dates. */
export const DateRange = ({ value, onChange }: { value: DateRangeValue; onChange: (v: DateRangeValue) => void }) => (
  <div className="flex flex-wrap items-center gap-2">
    <Select aria-label="Period" className="w-40" value={value.preset} onChange={(e) => {
      const p = PRESETS.find((x) => x.key === e.target.value);
      onChange(p ? { preset: p.key, ...p.range() } : { ...value, preset: 'custom' });
    }}>
      {PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
      <option value="custom">Custom dates</option>
    </Select>
    <Input aria-label="From" type="date" className="w-40" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ preset: 'custom', from: e.target.value, to: value.to })} />
    <span className="text-sm text-muted">to</span>
    <Input aria-label="To" type="date" className="w-40" value={value.to} min={value.from} onChange={(e) => e.target.value && onChange({ preset: 'custom', from: value.from, to: e.target.value })} />
  </div>
);

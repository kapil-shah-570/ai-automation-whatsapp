'use client';
import { useState } from 'react';
import { Input, Select } from '@/components/ui';

/** First or last moment of a day in this person's own time zone. */
const startOf = (day: string) => new Date(`${day}T00:00:00`).toISOString();
const endOf = (day: string) => new Date(`${day}T23:59:59.999`).toISOString();
const daysBack = (n: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d.toISOString(); };

/** Which days to show. Gives times the server understands, or nothing for all time. */
export function PeriodFilter({ onChange }: { onChange: (v: { from?: string; to?: string }) => void }) {
  const [choice, setChoice] = useState('all');
  const [days, setDays] = useState({ from: '', to: '' });
  const pick = (v: string) => {
    setChoice(v);
    if (v === 'custom') return onChange({ from: days.from ? startOf(days.from) : undefined, to: days.to ? endOf(days.to) : undefined });
    onChange({ from: v === 'all' ? undefined : daysBack(Number(v)), to: undefined });
  };
  const setDay = (patch: Partial<typeof days>) => {
    const next = { ...days, ...patch };
    setDays(next);
    onChange({ from: next.from ? startOf(next.from) : undefined, to: next.to ? endOf(next.to) : undefined });
  };
  return (
    <>
      <Select aria-label="Period" className="w-40" value={choice} onChange={(e) => pick(e.target.value)}>
        <option value="all">All time</option>
        <option value="0">Today</option>
        <option value="6">Last 7 days</option>
        <option value="29">Last 30 days</option>
        <option value="custom">Choose days…</option>
      </Select>
      {choice === 'custom' && <>
        <Input type="date" aria-label="From day" className="w-40" value={days.from} max={days.to || undefined} onChange={(e) => setDay({ from: e.target.value })} />
        <Input type="date" aria-label="To day" className="w-40" value={days.to} min={days.from || undefined} onChange={(e) => setDay({ to: e.target.value })} />
      </>}
    </>
  );
}

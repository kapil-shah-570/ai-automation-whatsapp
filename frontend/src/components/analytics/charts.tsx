'use client';
import { formatNumber, titleCase } from '@/lib/utils';

/** Small dependency-free charts (SVG/CSS) for dashboard series. */
export const DailyBars = ({ data, series }: { data: Record<string, number | string>[]; series: { key: string; label: string; className: string }[] }) => {
  const max = Math.max(1, ...data.map((d) => series.reduce((s, x) => s + Number(d[x.key] ?? 0), 0)));
  if (!data.length) return <p className="py-10 text-center text-sm text-muted">No activity in this period.</p>;
  return (
    <div>
      <div className="flex h-44 items-end gap-[2px]" role="img" aria-label="Daily activity chart">
        {data.map((d) => (
          <div key={String(d.date)} className="group relative flex flex-1 flex-col-reverse" title={`${d.date}: ${series.map((x) => `${x.label} ${d[x.key] ?? 0}`).join(', ')}`}>
            {series.map((x) => <div key={x.key} className={x.className} style={{ height: `${(Number(d[x.key] ?? 0) / max) * 170}px` }} />)}
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-muted"><span>{String(data[0]!.date)}</span><span>{String(data.at(-1)!.date)}</span></div>
      <div className="mt-2 flex flex-wrap gap-3 text-xs">{series.map((x) => <span key={x.key} className="flex items-center gap-1"><span className={`inline-block h-2 w-2 rounded-sm ${x.className}`} />{x.label}</span>)}</div>
    </div>
  );
};

export const BreakdownBars = ({ data, empty = 'No data yet.' }: { data: Record<string, number>; empty?: string }) => {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, n]) => s + n, 0);
  if (!total) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-2">
      {entries.map(([k, n]) => (
        <li key={k} className="text-sm">
          <div className="flex justify-between"><span>{titleCase(k)}</span><span className="tabular-nums text-muted">{formatNumber(n)} · {Math.round((n / total) * 100)}%</span></div>
          <div className="mt-1 h-2 rounded bg-surface-2"><div className="h-2 rounded bg-brand-600" style={{ width: `${(n / total) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
};

export const Funnel = ({ steps }: { steps: { label: string; value: number }[] }) => {
  const top = Math.max(1, steps[0]?.value ?? 0);
  return (
    <ul className="space-y-2">
      {steps.map((s) => (
        <li key={s.label} className="text-sm">
          <div className="flex justify-between"><span>{s.label}</span><span className="tabular-nums text-muted">{formatNumber(s.value)}{steps[0]?.value ? ` · ${Math.round((s.value / top) * 100)}%` : ''}</span></div>
          <div className="mt-1 h-3 rounded bg-surface-2"><div className="h-3 rounded bg-green-600" style={{ width: `${(s.value / top) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
};

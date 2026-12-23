import { formatNumber, titleCase } from '@/lib/utils';

/** Horizontal bars showing each category's share of the total. */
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

import { formatNumber } from '@/lib/utils';

/** Horizontal bars of average engagement score, best first. */
export function ScoreBars({ rows, empty = 'Not enough posts yet.' }: { rows: { label: string; posts: number; avgScore: number }[]; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.avgScore), 1);
  return (
    <ul className="space-y-2">
      {rows.map((r, i) => (
        <li key={r.label} className="text-sm">
          <div className="mb-0.5 flex justify-between gap-2"><span className={i === 0 ? 'font-semibold' : ''}>{r.label}</span><span className="text-xs text-muted">{formatNumber(r.avgScore)} avg · {r.posts} post{r.posts === 1 ? '' : 's'}</span></div>
          <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-800"><div className={`h-2 rounded-full ${i === 0 ? 'bg-brand-600' : 'bg-brand-300 dark:bg-brand-700'}`} style={{ width: `${Math.max(4, (r.avgScore / max) * 100)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

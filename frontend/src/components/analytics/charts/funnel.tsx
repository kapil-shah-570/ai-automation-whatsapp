import { formatNumber } from '@/lib/utils';

/** Steps that narrow down, e.g. sent → delivered → read. */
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

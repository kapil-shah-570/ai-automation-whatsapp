/** Stacked bars per day, e.g. messages sent and received. Dependency-free. */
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

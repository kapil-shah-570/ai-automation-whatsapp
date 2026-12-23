import { FACTS } from '../_lib/about-content';

/** Four plain facts about the product, in a hairline grid. */
export function FactsPanel() {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-default bg-[var(--border)]">
      {FACTS.map((f) => (
        <div key={f.label} className="bg-surface p-5">
          <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{f.label}</dt>
          <dd className="mt-3 font-display text-4xl leading-none">{f.value}</dd>
          <dd className="mt-2 text-xs text-muted">{f.note}</dd>
        </div>
      ))}
    </dl>
  );
}

import { Section } from '@/components/marketing';
import { MISSION } from '../_lib/about-content';

/** Mission and vision side by side, split by a hairline. */
export function MissionVision() {
  return (
    <Section tone="muted" rule>
      <div className="grid divide-y divide-[var(--border)] border-y border-default md:grid-cols-2 md:divide-x md:divide-y-0">
        {MISSION.map((m, i) => (
          <div key={m.title} className="py-10 md:px-10 md:first:pl-0 md:last:pr-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted"><span className="text-default">0{i + 2}</span> — {m.title}</p>
            <p className="mt-6 font-display text-[1.6rem] font-semibold leading-snug sm:text-[2rem]">{m.text}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

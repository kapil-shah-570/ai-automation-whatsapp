import { Section, SectionHeading } from '@/components/marketing';
import { PRINCIPLES } from '../_lib/about-content';

/** Commitments that never change, on the dark band. */
export function PrinciplesBand() {
  return (
    <Section tone="band">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.5fr] lg:gap-24">
        <SectionHeading onBand index="05" kicker="Principles" title={<>Lines we <em>don&apos;t cross.</em></>} split={false} />
        <ol className="border-t border-band">
          {PRINCIPLES.map((p, i) => (
            <li key={p} className="flex gap-6 border-b border-band py-5 text-lg leading-snug">
              <span className="w-6 shrink-0 pt-1 font-mono text-[11px] text-band-muted">{String(i + 1).padStart(2, '0')}</span>{p}
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}

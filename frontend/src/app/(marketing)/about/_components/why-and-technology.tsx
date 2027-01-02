import { CheckList, Section, SectionHeading } from '@/components/marketing';
import { TECHNOLOGY, WHY } from '../_lib/about-content';

/** Reasons to choose it, next to how it is built. */
export function WhyAndTechnology() {
  return (
    <Section tone="muted" rule>
      <div className="grid gap-16 lg:grid-cols-2 lg:gap-24">
        <div>
          <SectionHeading index="07" kicker="Why AutomateAI" title="Why choose us" split={false} />
          <div className="mt-8"><CheckList items={WHY} /></div>
        </div>
        <div>
          <SectionHeading index="08" kicker="Technology" title="How it is built" split={false} />
          <div className="mt-8 space-y-5 text-[17px] leading-relaxed text-muted">{TECHNOLOGY.map((t) => <p key={t}>{t}</p>)}</div>
        </div>
      </div>
    </Section>
  );
}

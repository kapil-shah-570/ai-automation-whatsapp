import { Reveal, Section, SectionHeading } from '@/components/marketing';
import { USE_CASES } from '../_lib/home-content';
import { UseCaseCard } from './use-case-card';

/** Who it is for, shown through the messages they get. */
export function UseCases() {
  return (
    <Section tone="muted" rule>
      <SectionHeading index="05" kicker="Who it's for" title={<>Made for businesses that <em>live on chat.</em></>} intro="If your customers message you before they book, buy or visit, this is for you." />
      <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {USE_CASES.map((u) => <Reveal key={u.industry}><UseCaseCard item={u} /></Reveal>)}
      </div>
    </Section>
  );
}

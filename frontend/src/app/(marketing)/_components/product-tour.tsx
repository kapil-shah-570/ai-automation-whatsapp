import { Section, SectionHeading } from '@/components/marketing';
import { TOUR } from '../_lib/home-content';
import { TourRow } from './tour-row';

/** The four main parts of the product, one after another. */
export function ProductTour() {
  return (
    <Section tone="muted" rule>
      <SectionHeading index="02" kicker="The product" title={<>Four tools that work <em>as one.</em></>}
        intro="An inbox your team shares, an assistant that answers from your facts, a way to find new customers, and campaigns that land. All in one account." />
      <div className="mt-20 space-y-28">
        {TOUR.map((t, i) => <TourRow key={t.id} item={t} index={i} flip={i % 2 === 1} />)}
      </div>
    </Section>
  );
}

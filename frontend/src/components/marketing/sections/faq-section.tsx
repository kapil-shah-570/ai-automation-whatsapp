import { FaqList, type FaqItem } from './faq-list';
import { Section } from './section';
import { SectionHeading } from './section-heading';

/** Heading on the left, questions on the right. */
export function FaqSection({ index, title = 'Questions, answered', intro, items }: { index?: string; title?: string; intro?: string; items: FaqItem[] }) {
  return (
    <Section rule>
      <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr] lg:gap-20">
        <div className="lg:sticky lg:top-28 lg:self-start"><SectionHeading index={index} kicker="FAQ" title={title} intro={intro} split={false} /></div>
        <FaqList items={items} />
      </div>
    </Section>
  );
}

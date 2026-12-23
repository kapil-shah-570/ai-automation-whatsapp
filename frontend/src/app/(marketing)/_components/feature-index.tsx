import { ArrowLink, Section, SectionHeading } from '@/components/marketing';
import { FEATURES } from '../_lib/home-content';

/** Everything else in the product, as a compact two-column index. */
export function FeatureIndex() {
  return (
    <Section>
      <SectionHeading index="04" kicker="Also included" title={<>And everything <em>around it.</em></>} intro="The pieces that make the day-to-day run smoothly, included in the same account." />
      <dl className="mt-14 grid border-t border-default sm:grid-cols-2 sm:gap-x-16">
        {FEATURES.map((f) => (
          <div key={f.title} className="grid gap-1 border-b border-default py-5 sm:grid-cols-[180px_1fr] sm:gap-6">
            <dt className="font-medium">{f.title}</dt>
            <dd className="text-[15px] leading-relaxed text-muted">{f.text}</dd>
          </div>
        ))}
      </dl>
      <ArrowLink href="/services" className="mt-10">See every service</ArrowLink>
    </Section>
  );
}

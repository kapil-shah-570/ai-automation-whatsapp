import { Reveal, Section, SectionHeading } from '@/components/marketing';
import { PROBLEMS } from '../_lib/home-content';

/** The everyday problem, before the product. */
export function ProblemSection() {
  return (
    <Section>
      <SectionHeading index="01" kicker="The problem" title={<>Your customers are writing. <em>Who&apos;s answering?</em></>}
        intro="Most messages a business gets are the same few questions, often at the worst possible time. Every one left waiting is a booking, a sale or a customer that goes elsewhere." />
      <div className="mt-16 grid gap-10 md:grid-cols-3 md:gap-8">
        {PROBLEMS.map((p, i) => (
          <Reveal key={p.title}>
            <div className="border-t-2 border-[var(--color-brand-500)] pt-6">
              <p className="font-mono text-[11px] text-muted">0{i + 1}</p>
              <h3 className="mt-4 text-xl font-medium leading-snug">{p.title}</h3>
              <p className="mt-3 leading-relaxed text-muted">{p.text}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

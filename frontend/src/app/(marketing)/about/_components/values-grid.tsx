import { Reveal, Section, SectionHeading } from '@/components/marketing';
import { VALUES } from '../_lib/about-content';

/** What we value, numbered, without decoration. */
export function ValuesGrid() {
  return (
    <Section>
      <SectionHeading index="04" kicker="Values" title={<>What we <em>care about.</em></>} intro="The decisions behind the product, from how the AI behaves to who can see your data." />
      <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {VALUES.map((v, i) => (
          <Reveal key={v.title}>
            <div className="border-t border-[var(--text)] pt-6">
              <p className="font-mono text-[11px] text-muted">{String(i + 1).padStart(2, '0')}</p>
              <h3 className="mt-4 text-xl font-medium">{v.title}</h3>
              <p className="mt-2 leading-relaxed text-muted">{v.text}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

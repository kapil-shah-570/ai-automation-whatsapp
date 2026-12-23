import { Reveal, Section, SectionHeading } from '@/components/marketing';
import { ONBOARDING } from '../_lib/services-content';

/** How a new business gets set up, as a timeline on the dark band. */
export function OnboardingProcess() {
  return (
    <Section tone="band">
      <SectionHeading onBand index="02" kicker="Getting started" title={<>From first call to first <em>automatic reply.</em></>} intro="We set you up step by step, and stay with you while the assistant learns your business." />
      <ol className="relative mt-16 grid gap-10 md:grid-cols-4 md:gap-6">
        <span aria-hidden className="absolute left-0 right-0 top-[15px] hidden h-px bg-[var(--band-line)] md:block" />
        {ONBOARDING.map((s, i) => (
          <li key={s.title}>
            <Reveal>
              <span className="relative flex h-8 w-8 items-center justify-center rounded-full border border-[var(--color-brand-400)]/50 bg-[var(--band)] text-[var(--color-brand-300)] font-mono text-[11px]">{i + 1}</span>
              <h3 className="mt-6 text-lg font-medium">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-band-muted">{s.text}</p>
            </Reveal>
          </li>
        ))}
      </ol>
    </Section>
  );
}

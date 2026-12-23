import { Reveal, Section, SectionHeading } from '@/components/marketing';
import { PIPELINE } from '../_lib/home-content';

/** What happens to every incoming message, step by step (on the dark band). */
export function ReplyPipeline() {
  return (
    <Section tone="band" id="how" className="scroll-mt-16">
      <SectionHeading onBand index="03" kicker="How a reply is made" title={<>It reads first. <em>Then</em> it answers.</>}
        intro="Every message goes through the same four steps, and every step is logged, so you can always see why it answered the way it did." />
      <ol className="relative mt-16 grid gap-10 md:grid-cols-4 md:gap-6">
        <span aria-hidden className="absolute left-0 right-0 top-[15px] hidden h-px bg-[var(--band-line)] md:block" />
        {PIPELINE.map((s, i) => (
          <li key={s.title}>
            <Reveal>
              <span className="relative flex h-8 w-8 items-center justify-center rounded-full border border-[var(--color-brand-400)]/50 bg-[var(--band)] font-mono text-[11px] text-[var(--color-brand-300)]">{i + 1}</span>
              <h3 className="mt-6 text-lg font-medium">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-band-muted">{s.text}</p>
            </Reveal>
          </li>
        ))}
      </ol>
    </Section>
  );
}

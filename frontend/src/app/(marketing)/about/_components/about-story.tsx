import { Kicker, Reveal, Section } from '@/components/marketing';
import { PULL_QUOTE, STORY } from '../_lib/about-content';

/** Why AutomateAI exists, set like a magazine page. */
export function AboutStory() {
  const [lead, ...rest] = STORY;
  return (
    <Section>
      <div className="grid gap-12 lg:grid-cols-[1fr_1.5fr] lg:gap-24">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Kicker index="01">Our story</Kicker>
          <h2 className="mt-5 font-display text-[2.1rem] leading-[1.1] sm:text-[2.6rem] text-balance">Built for businesses that run on <em>conversations.</em></h2>
        </div>
        <div className="space-y-7">
          <p className="text-xl leading-relaxed sm:text-[22px]">{lead}</p>
          <Reveal>
            <blockquote className="border-l-2 border-[var(--color-brand-500)] py-1 pl-6 font-display text-[1.75rem] font-semibold leading-snug sm:text-[2.1rem]">{PULL_QUOTE}</blockquote>
          </Reveal>
          {rest.map((p) => <p key={p.slice(0, 20)} className="text-[17px] leading-relaxed text-muted">{p}</p>)}
        </div>
      </div>
    </Section>
  );
}

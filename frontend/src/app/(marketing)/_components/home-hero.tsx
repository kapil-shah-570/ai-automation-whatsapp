import { ArrowLink, ButtonLink, Container, Kicker } from '@/components/marketing';
import { HERO_POINTS } from '../_lib/home-content';
import { HeroVisual } from './hero-visual';

/** Top of the home page: the promise on the left, a real conversation on the right. */
export function HomeHero() {
  return (
    <section className="relative overflow-hidden">
      <Container className="grid items-center gap-16 pb-20 pt-14 sm:pt-20 lg:grid-cols-[1.1fr_1fr] lg:gap-10 lg:pb-28">
        <div className="animate-rise">
          <Kicker><span className="relative mr-2 inline-flex h-2 w-2"><span className="absolute inset-0 animate-ping rounded-full bg-emerald-500 opacity-60" /><span className="relative h-2 w-2 rounded-full bg-emerald-500" /></span>WhatsApp &amp; email, answered</Kicker>
          <h1 className="mt-7 font-display text-[2.75rem] font-extrabold leading-[1.04] sm:text-[4rem] xl:text-[4.6rem] text-balance">
            Every customer message, <em>answered.</em>
          </h1>
          <p className="mt-8 max-w-lg text-lg leading-relaxed text-muted">
            AutomateAI replies to your customers on WhatsApp and email within seconds, from what your business actually knows. When it isn&apos;t sure, your team takes over.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-x-7 gap-y-4">
            <ButtonLink href="/register" size="lg">Get started</ButtonLink>
            <ArrowLink href="#how">See how a reply is made</ArrowLink>
          </div>
        </div>
        <HeroVisual />
      </Container>
      <Container>
        <ul className="grid grid-cols-2 border-t border-default sm:grid-cols-4">
          {HERO_POINTS.map((p, i) => (
            <li key={p} className="border-default py-5 pr-4 font-mono text-[11px] uppercase leading-relaxed tracking-[0.12em] text-muted sm:border-l sm:pl-5 sm:first:border-l-0 sm:first:pl-0">
              <span className="text-default">0{i + 1}</span> · {p}
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

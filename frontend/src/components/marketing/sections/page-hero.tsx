import type { ReactNode } from 'react';
import { Container } from './container';
import { Kicker } from './kicker';

/** Title band at the top of the About, Services and Contact pages: left-aligned, large serif title, optional actions and aside. */
export function PageHero({ kicker, title, intro, children, aside }: { kicker: string; title: ReactNode; intro: ReactNode; children?: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-b border-default">
      <Container className="grid gap-12 pb-16 pt-16 sm:pb-20 sm:pt-24 lg:grid-cols-[1.4fr_1fr] lg:items-end lg:gap-20">
        <div className="animate-rise">
          <Kicker>{kicker}</Kicker>
          <h1 className="mt-6 font-display text-[2.6rem] leading-[1.06] sm:text-6xl lg:text-[4.25rem] text-balance">{title}</h1>
          <p className="mt-7 max-w-xl text-lg leading-relaxed text-muted">{intro}</p>
          {children && <div className="mt-9">{children}</div>}
        </div>
        {aside && <div className="animate-rise [animation-delay:120ms]">{aside}</div>}
      </Container>
    </section>
  );
}

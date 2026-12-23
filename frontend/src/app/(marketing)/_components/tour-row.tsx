import { ArrowLink, CheckList, Reveal } from '@/components/marketing';
import { cn } from '@/lib/utils';
import type { TourItem } from '../_lib/home-content';
import { TourVisual } from './tour-visual';

/** One part of the product: words on one side, the screen on the other. */
export function TourRow({ item, index, flip }: { item: TourItem; index: number; flip?: boolean }) {
  return (
    <article id={item.id} className="grid scroll-mt-24 items-center gap-12 lg:grid-cols-2 lg:gap-20">
      <div className={cn(flip && 'lg:order-2')}>
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted"><span className="text-default">0{index + 1}</span> / {item.name}</p>
        <h3 className="mt-5 font-display text-[2rem] leading-[1.12] sm:text-[2.4rem] text-balance">{item.title}</h3>
        <p className="mt-5 max-w-md text-[17px] leading-relaxed text-muted">{item.text}</p>
        <CheckList items={item.points} className="mt-8 max-w-md" />
        <ArrowLink href={`/services#${item.id === 'campaigns' ? 'email' : item.id}`} className="mt-7">More about {item.name.toLowerCase()}</ArrowLink>
      </div>
      <Reveal className={cn(flip && 'lg:order-1')}><TourVisual kind={item.visual} /></Reveal>
    </article>
  );
}

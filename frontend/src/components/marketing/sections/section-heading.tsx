import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Kicker } from './kicker';

/**
 * Section title. On wide screens the intro sits to the right of the title (`split`), which reads
 * more like an editorial page than a centred template.
 */
export function SectionHeading({ index, kicker, title, intro, split = true, className, onBand }: {
  index?: string; kicker: string; title: ReactNode; intro?: ReactNode; split?: boolean; className?: string; onBand?: boolean;
}) {
  return (
    <div className={cn('grid gap-6', split && intro && 'lg:grid-cols-[1.25fr_1fr] lg:items-end lg:gap-16', className)}>
      <div>
        <Kicker index={index} onBand={onBand}>{kicker}</Kicker>
        <h2 className="mt-5 font-display text-[2.1rem] leading-[1.1] sm:text-[2.6rem] lg:text-[3.1rem] text-balance">{title}</h2>
      </div>
      {intro && <p className={cn('max-w-xl text-base leading-relaxed sm:text-lg', onBand ? 'text-band-muted' : 'text-muted')}>{intro}</p>}
    </div>
  );
}

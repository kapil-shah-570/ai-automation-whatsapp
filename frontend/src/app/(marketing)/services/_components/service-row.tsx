import { CheckList, Reveal } from '@/components/marketing';
import type { Service } from '../_lib/services-content';

/** One service as a ledger row: number and name, what it does, what you get. */
export function ServiceRow({ service, index }: { service: Service; index: number }) {
  return (
    <article id={service.id} className="scroll-mt-24 border-t border-default py-14 first:border-t-0 first:pt-4">
      <Reveal className="grid gap-8 lg:grid-cols-[200px_1.2fr_1fr] lg:gap-14">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted"><span className="text-default">{String(index + 1).padStart(2, '0')}</span> / {service.name}</p>
        <div>
          <h3 className="font-display text-[1.75rem] leading-[1.15] sm:text-[2.1rem] text-balance">{service.title}</h3>
          <p className="mt-5 text-[17px] leading-relaxed text-muted">{service.text}</p>
        </div>
        <div>
          <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">What you get</p>
          <CheckList items={service.points} />
        </div>
      </Reveal>
    </article>
  );
}

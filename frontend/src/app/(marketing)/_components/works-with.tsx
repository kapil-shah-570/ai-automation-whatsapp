import { Container } from '@/components/marketing';
import { WORKS_WITH } from '../_lib/home-content';

/** The services it connects to, set as plain type (no logos). */
export function WorksWith() {
  return (
    <section className="border-y border-default bg-surface-2/50">
      <Container className="flex flex-col gap-4 py-7 sm:flex-row sm:items-baseline sm:gap-10">
        <p className="shrink-0 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Works with</p>
        <ul className="flex flex-wrap gap-x-2 gap-y-1 text-[15px]">
          {WORKS_WITH.map((n, i) => <li key={n} className="flex items-center gap-2">{i > 0 && <span aria-hidden className="text-muted/50">/</span>}{n}</li>)}
        </ul>
      </Container>
    </section>
  );
}

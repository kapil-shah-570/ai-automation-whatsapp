import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { Container } from './container';

type Tone = 'plain' | 'muted' | 'band';

/**
 * A full-width band of the page. `muted` is a slightly darker paper; `band` is the dark ink band
 * (stays dark in both themes). `rule` draws a hairline at the top.
 */
export function Section({ className, tone = 'plain', rule, children, ...p }: HTMLAttributes<HTMLElement> & { tone?: Tone; rule?: boolean }) {
  return (
    <section className={cn('py-20 sm:py-28', tone === 'muted' && 'bg-surface-2/60', tone === 'band' && 'bg-band text-band', rule && 'border-t border-default', className)} {...p}>
      <Container>{children}</Container>
    </section>
  );
}

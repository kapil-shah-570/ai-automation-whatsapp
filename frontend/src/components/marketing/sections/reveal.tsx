import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Rises into place as it scrolls into view, using CSS scroll-driven animation (no JavaScript).
 * Content is never hidden: browsers without support, and people who prefer reduced motion, simply see it.
 */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('site-reveal', className)}>{children}</div>;
}

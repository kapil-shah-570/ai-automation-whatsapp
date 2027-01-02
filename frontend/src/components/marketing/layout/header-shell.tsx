'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Sticky header frame: see-through at the top of the page, solid with a hairline once you scroll. */
export function HeaderShell({ children }: { children: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={cn('sticky top-0 z-40 border-b print:hidden transition-colors duration-300', scrolled ? 'border-default bg-[color-mix(in_srgb,var(--bg)_86%,transparent)] backdrop-blur-md' : 'border-transparent bg-transparent')}>
      {children}
    </header>
  );
}

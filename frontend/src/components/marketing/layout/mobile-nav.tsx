'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { SITE_NAV } from '@/config/site';
import { HeaderActions } from './header-actions';
import { NavLink } from './nav-link';
import { ThemeToggle } from './theme-toggle';

/** Full-screen menu for small screens. Closes on navigation and with Escape; the page behind does not scroll. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) { setLastPath(pathname); setOpen(false); }
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open]);

  return (
    <div className="md:hidden">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? 'Close menu' : 'Open menu'}
        className="relative z-50 flex h-9 w-9 items-center justify-center rounded-full text-default hover:bg-surface-2">
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>
      {open && (
        <div id="mobile-menu" className="fixed inset-0 z-40 flex flex-col bg-app px-5 pb-8 pt-20 animate-rise">
          <nav aria-label="Main" className="flex-1 divide-y divide-[var(--border)] border-y border-default">
            {SITE_NAV.map((l) => <NavLink key={l.href} {...l} large />)}
          </nav>
          <div className="mt-8 flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Theme</span>
            <ThemeToggle variant="segmented" />
          </div>
          <div className="mt-6"><HeaderActions stacked /></div>
        </div>
      )}
    </div>
  );
}

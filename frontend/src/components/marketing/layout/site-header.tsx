import { SITE_NAV } from '@/config/site';
import { Container } from '../sections/container';
import { HeaderActions } from './header-actions';
import { HeaderShell } from './header-shell';
import { MobileNav } from './mobile-nav';
import { NavLink } from './nav-link';
import { SiteLogo } from './site-logo';
import { ThemeToggle } from './theme-toggle';

/** Top bar of the public website: logo, menu, theme switch, log in and sign up. */
export function SiteHeader() {
  return (
    <HeaderShell>
      <Container className="flex h-16 items-center justify-between gap-6">
        <SiteLogo className="relative z-50" />
        <nav className="hidden items-center md:flex" aria-label="Main">
          {SITE_NAV.map((l) => <NavLink key={l.href} {...l} />)}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <ThemeToggle />
          <span aria-hidden className="mx-1 h-5 w-px bg-[var(--border)]" />
          <HeaderActions />
        </div>
        <MobileNav />
      </Container>
    </HeaderShell>
  );
}

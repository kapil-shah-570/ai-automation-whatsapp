import Link from 'next/link';
import { SITE, SITE_FOOTER } from '@/config/site';
import { Container } from '../sections/container';
import { SiteLogo } from './site-logo';
import { ThemeToggle } from './theme-toggle';

/** Footer: a short statement, link columns, theme switch and small print. */
export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-default print:hidden">
      <Container className="grid gap-14 py-16 sm:py-20 lg:grid-cols-[1fr_2.4fr]">
        <div>
          <SiteLogo />
          <p className="mt-6 max-w-sm font-display text-2xl leading-snug">{SITE.tagline}.</p>
          {SITE.contact.email && <a href={`mailto:${SITE.contact.email}`} className="mt-6 inline-block text-sm text-muted underline decoration-[var(--border)] underline-offset-4 hover:text-default">{SITE.contact.email}</a>}
        </div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-4">
          {SITE_FOOTER.map((col) => (
            <div key={col.title}>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">{col.title}</p>
              <ul className="mt-5 space-y-3">
                {col.links.map((l) => <li key={l.href}><Link href={l.href} className="text-sm text-default/80 transition hover:text-default">{l.label}</Link></li>)}
              </ul>
            </div>
          ))}
        </div>
      </Container>
      <Container className="flex flex-col gap-4 border-t border-default py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>© {year} {SITE.name}. Built on the official WhatsApp Business Platform.</p>
        <ThemeToggle variant="segmented" />
      </Container>
    </footer>
  );
}

import { SiteFooter, SiteHeader } from '@/components/marketing';
import { SessionCheck } from '@/hooks/use-signed-in';
import { cn } from '@/lib/utils';
import { display, mono, sans } from './fonts';

/** Shared frame of the public website: its own palette and typefaces, header on top, footer at the bottom. */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={cn('site flex min-h-screen flex-col bg-app text-default', display.variable, sans.variable, mono.variable)}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">Skip to content</a>
      <SessionCheck />
      <SiteHeader />
      <main id="main" className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}

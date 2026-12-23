import Link from 'next/link';
import { SITE } from '@/config/site';
import { cn } from '@/lib/utils';

/** The mark: a speech shape on a brand-blue tile, with an emerald "online" dot. */
function Mark() {
  return (
    <svg viewBox="0 0 28 28" className="h-7 w-7" aria-hidden>
      <defs><linearGradient id="site-mark" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--color-brand-500)" /><stop offset="1" stopColor="var(--color-brand-700)" /></linearGradient></defs>
      <rect width="28" height="28" rx="8" fill="url(#site-mark)" />
      <path d="M8 9.5a2.5 2.5 0 0 1 2.5-2.5h7A2.5 2.5 0 0 1 20 9.5v4a2.5 2.5 0 0 1-2.5 2.5H13l-3.2 2.6c-.5.4-1.3 0-1.3-.6V16A2.5 2.5 0 0 1 8 13.5z" className="fill-white" />
      <circle cx="19.5" cy="18.5" r="3.4" className="fill-[var(--accent)] stroke-white" strokeWidth="1.4" />
    </svg>
  );
}

/** Brand mark + name, links home. */
export function SiteLogo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn('flex items-center gap-2.5', className)} aria-label={`${SITE.name} home`}>
      <Mark />
      <span className="font-display text-[18px] font-bold text-default">{SITE.name}</span>
    </Link>
  );
}

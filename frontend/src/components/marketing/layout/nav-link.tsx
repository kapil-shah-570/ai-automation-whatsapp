'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import type { SiteLink } from '@/config/site';

/** Menu link; the current page gets a small dot underneath. */
export function NavLink({ href, label, onClick, large }: SiteLink & { onClick?: () => void; large?: boolean }) {
  const pathname = usePathname();
  const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
  return (
    <Link href={href} onClick={onClick} aria-current={active ? 'page' : undefined}
      className={cn('relative transition', large ? 'block py-3 font-display text-3xl' : 'px-3 py-2 text-sm', active ? 'text-default' : 'text-muted hover:text-default')}>
      {label}
      {active && !large && <span aria-hidden className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-[var(--color-brand-500)]" />}
    </Link>
  );
}

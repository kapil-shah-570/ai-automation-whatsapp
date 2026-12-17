'use client';
import Link from 'next/link';
import { cn } from '@/lib/utils';

export const ActionTile = ({ href, icon, color, title, sub, highlight }: { href: string; icon: React.ReactNode; color: string; title: string; sub: string; highlight?: boolean }) => (
  <Link href={href} className={cn('group flex items-center gap-4 rounded-2xl border border-default bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md', highlight && 'ring-2 ring-amber-400')}>
    <span className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white', color)}>{icon}</span>
    <span className="min-w-0">
      <span className="block font-semibold group-hover:text-brand-600">{title}</span>
      <span className={cn('block truncate text-sm', highlight ? 'font-medium text-amber-700 dark:text-amber-400' : 'text-muted')}>{sub}</span>
    </span>
  </Link>
);

'use client';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { useAuthStore } from '@/stores/auth-store';
import { cn } from '@/lib/utils';

/** "Log in / Get started", or "Open dashboard" when this tab is already signed in. */
export function HeaderActions({ stacked }: { stacked?: boolean }) {
  const signedIn = useAuthStore((s) => s.status === 'authenticated');
  const primary = cn('inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold transition hover:bg-[var(--color-brand-700)]', stacked && 'h-12 w-full text-base');
  if (signedIn) return <Link href="/dashboard" className={primary}>Open dashboard <ArrowUpRight className="h-4 w-4" /></Link>;
  return (
    <div className={cn('flex items-center gap-1', stacked && 'flex-col-reverse gap-3')}>
      <Link href="/login" className={cn('px-3 py-2 text-sm text-muted transition hover:text-default', stacked && 'w-full rounded-full border border-default py-3 text-center text-base text-default')}>Log in</Link>
      <Link href="/register" className={primary}>Get started</Link>
    </div>
  );
}

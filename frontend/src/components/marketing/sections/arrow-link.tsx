import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Text link with an arrow that nudges on hover. */
export function ArrowLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn('group inline-flex items-center gap-1.5 text-sm font-medium underline decoration-[var(--border)] decoration-1 underline-offset-[6px] transition hover:decoration-current', className)}>
      {children}<ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
    </Link>
  );
}

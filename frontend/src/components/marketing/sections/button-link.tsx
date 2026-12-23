import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'onBand' | 'onBandGhost';
const STYLES: Record<Variant, string> = {
  primary: 'bg-primary hover:bg-[var(--color-brand-700)]',
  secondary: 'border border-default bg-surface text-default shadow-sm hover:border-[var(--color-brand-300)] hover:text-[var(--color-brand-700)] dark:hover:text-[var(--color-brand-300)]',
  onBand: 'bg-white text-[#0a1631] shadow-[0_8px_24px_-10px_rgb(0_0_0/0.5)] hover:bg-[var(--color-brand-50)]',
  onBandGhost: 'border border-white/20 text-band hover:border-white/50 hover:bg-white/5',
};

/** Call-to-action link styled as a button. Brand blue by default; white on the dark band. */
export function ButtonLink({ href, variant = 'primary', size = 'md', className, children }: { href: string; variant?: Variant; size?: 'md' | 'lg'; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn('inline-flex items-center justify-center gap-2 rounded-full font-semibold transition duration-200 hover:-translate-y-px', size === 'lg' ? 'h-12 px-6 text-[15px]' : 'h-10 px-5 text-sm', STYLES[variant], className)}>
      {children}
    </Link>
  );
}

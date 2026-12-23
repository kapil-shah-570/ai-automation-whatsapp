import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/** Page width and side padding used by every section. */
export function Container({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mx-auto w-full max-w-[1200px] px-5 sm:px-8', className)} {...p} />;
}

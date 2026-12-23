import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/** Rounded panel that groups related content. */
export const Card = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('rounded-xl border border-default bg-surface shadow-sm', className)} {...p} />
);

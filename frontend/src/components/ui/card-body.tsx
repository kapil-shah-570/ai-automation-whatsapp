import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/** Padded content area of a card. */
export const CardBody = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => <div className={cn('p-5', className)} {...p} />;

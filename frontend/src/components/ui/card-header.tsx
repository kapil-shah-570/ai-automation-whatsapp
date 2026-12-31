import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Title row of a card, with optional description and actions. */
export const CardHeader = ({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) => (
  <div className={cn('flex flex-wrap items-start justify-between gap-3 border-b border-default px-5 py-4', className)}>
    <div className="min-w-0">
      <h3 className="font-semibold">{title}</h3>
      {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
    </div>
    {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

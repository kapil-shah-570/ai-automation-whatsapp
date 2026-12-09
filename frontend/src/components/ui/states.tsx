import type { ReactNode } from 'react';
import { AlertCircle, Inbox } from 'lucide-react';
import { Button } from './button';
import { errorMessage } from '@/lib/api-client';

export const EmptyState = ({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) => (
  <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
    <div className="mb-1 rounded-full bg-surface-2 p-3 text-muted">{icon ?? <Inbox className="h-6 w-6" />}</div>
    <p className="font-medium">{title}</p>
    {description && <p className="max-w-md text-sm text-muted">{description}</p>}
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export const ErrorState = ({ error, onRetry }: { error: unknown; onRetry?: () => void }) => (
  <div role="alert" className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
    <AlertCircle className="h-8 w-8 text-red-500" />
    <p className="font-medium">Could not load data</p>
    <p className="max-w-md text-sm text-muted">{errorMessage(error)}</p>
    {onRetry && <Button variant="outline" size="sm" onClick={onRetry} className="mt-2">Try again</Button>}
  </div>
);

/** Banner explaining an integration that still needs credentials. */
export const NotConfiguredBanner = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
    <div><p className="font-medium">{title}</p><div className="mt-0.5">{children}</div></div>
    {action}
  </div>
);

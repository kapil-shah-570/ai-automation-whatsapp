import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';

/** Shown when a list or section has nothing in it yet. */
export const EmptyState = ({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) => (
  <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
    <div className="mb-1 rounded-full bg-surface-2 p-3 text-muted">{icon ?? <Inbox className="h-6 w-6" />}</div>
    <p className="font-medium">{title}</p>
    {description && <p className="max-w-md text-sm text-muted">{description}</p>}
    {action && <div className="mt-2">{action}</div>}
  </div>
);

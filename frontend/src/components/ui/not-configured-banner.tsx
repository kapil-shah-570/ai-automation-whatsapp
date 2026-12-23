import type { ReactNode } from 'react';

/** Banner explaining an integration that still needs credentials. */
export const NotConfiguredBanner = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
    <div><p className="font-medium">{title}</p><div className="mt-0.5">{children}</div></div>
    {action}
  </div>
);

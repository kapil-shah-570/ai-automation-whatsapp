import type { ReactNode } from 'react';
export const PageHeader = ({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0 max-w-full">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <div className="mt-1 text-sm text-muted">{description}</div>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

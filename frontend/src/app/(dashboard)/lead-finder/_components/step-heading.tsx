import type { ReactNode } from 'react';

/** Numbered step title ("2  Filter the results"). */
export const StepHeading = ({ n, title, children }: { n: number; title: string; children?: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-2">
    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">{n}</span>
    <h3 className="font-semibold">{title}</h3>
    {children}
  </div>
);

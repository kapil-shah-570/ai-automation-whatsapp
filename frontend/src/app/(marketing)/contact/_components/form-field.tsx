import { cloneElement, isValidElement, useId, type ReactElement } from 'react';

/** Label, control and error message, wired together for screen readers. */
export function FormField({ label, optional, error, children }: { label: string; optional?: boolean; error?: string; children: ReactElement<Record<string, unknown>> }) {
  const id = useId();
  const control = isValidElement(children) ? cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-err` : undefined }) : children;
  return (
    <div>
      <label htmlFor={id} className="mb-2 flex items-baseline justify-between text-sm font-medium">
        {label}{optional && <span className="font-mono text-[10px] uppercase tracking-wider text-muted">Optional</span>}
      </label>
      {control}
      {error && <p id={`${id}-err`} className="mt-1.5 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

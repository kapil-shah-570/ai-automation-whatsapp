import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export const Checkbox = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label?: string }>(({ label, className, ...p }, ref) => (
  <label className={cn('inline-flex cursor-pointer items-center gap-2 text-sm', className)}>
    <input ref={ref} type="checkbox" className="h-4 w-4 rounded border-default accent-brand-600" {...p} />
    {label}
  </label>
));
Checkbox.displayName = 'Checkbox';

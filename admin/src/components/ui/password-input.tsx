'use client';
import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { Check, Eye, EyeOff, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { inputBase } from './input-styles';

/** Password box with a lock icon and a show/hide toggle. Takes the props react-hook-form's register() gives. */
export const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { matched?: boolean }>(({ className, matched, ...p }, ref) => {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input ref={ref} type={show ? 'text' : 'password'} className={cn(inputBase, 'h-10 pl-9 pr-16', className)} {...p} />
      <Check className={cn('pointer-events-none absolute right-10 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-500 transition-all duration-300', matched ? 'scale-100 opacity-100' : 'scale-50 opacity-0')} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted transition hover:bg-surface-2 hover:text-default"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
});
PasswordInput.displayName = 'PasswordInput';

'use client';
import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { Check, Eye, EyeOff, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { inputBase } from '@/components/ui/input-styles';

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

const RULES = [
  { label: '10+ characters', test: (v: string) => v.length >= 10 },
  { label: 'Uppercase letter', test: (v: string) => /[A-Z]/.test(v) },
  { label: 'Lowercase letter', test: (v: string) => /[a-z]/.test(v) },
  { label: 'Number', test: (v: string) => /\d/.test(v) },
];
const LEVELS = [
  { label: 'Too weak', bar: 'bg-red-500', text: 'text-red-600' },
  { label: 'Weak', bar: 'bg-orange-500', text: 'text-orange-600' },
  { label: 'Fair', bar: 'bg-amber-500', text: 'text-amber-600' },
  { label: 'Good', bar: 'bg-lime-500', text: 'text-lime-600' },
  { label: 'Strong', bar: 'bg-emerald-500', text: 'text-emerald-600' },
];

/** Live strength bars and the rules the server checks, each turning green as it is met. */
export function PasswordStrength({ value }: { value: string }) {
  const met = RULES.map((r) => r.test(value));
  const passed = met.filter(Boolean).length;
  // All rules plus extra length or a symbol counts as strong.
  const score = passed < 4 ? Math.max(0, passed - 1) : value.length >= 14 || /[^A-Za-z0-9]/.test(value) ? 4 : 3;
  const level = LEVELS[score]!;
  return (
    <div className="mt-2 space-y-2" aria-live="polite">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1">
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
              <span className={cn('block h-full rounded-full transition-all duration-500 ease-out', level.bar)} style={{ width: value && i <= Math.max(1, score) ? '100%' : '0%' }} />
            </span>
          ))}
        </div>
        {value && <span className={cn('w-16 text-right text-xs font-medium', level.text)}>{level.label}</span>}
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1">
        {RULES.map((r, i) => (
          <li key={r.label} className={cn('flex items-center gap-1.5 text-xs transition-colors duration-300', met[i] ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted')}>
            <span className={cn('flex h-3.5 w-3.5 items-center justify-center rounded-full border transition-all duration-300', met[i] ? 'scale-100 border-emerald-500 bg-emerald-500 text-white' : 'border-current')}>
              {met[i] && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
            </span>
            {r.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

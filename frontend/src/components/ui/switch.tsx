'use client';
import { cn } from '@/lib/utils';
export const Switch = ({ checked, onChange, label, disabled, description }: { checked: boolean; onChange: (v: boolean) => void; label?: string; description?: string; disabled?: boolean }) => (
  <label className={cn('flex cursor-pointer items-start justify-between gap-4', disabled && 'cursor-not-allowed opacity-60')}>
    {(label || description) && (
      <span>
        {label && <span className="block text-sm font-medium">{label}</span>}
        {description && <span className="block text-xs text-muted">{description}</span>}
      </span>
    )}
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative inline-flex h-5 w-9 shrink-0 rounded-full transition', checked ? 'bg-brand-600' : 'bg-gray-300 dark:bg-gray-600')}
    >
      <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition', checked ? 'left-[18px]' : 'left-0.5')} />
    </button>
  </label>
);

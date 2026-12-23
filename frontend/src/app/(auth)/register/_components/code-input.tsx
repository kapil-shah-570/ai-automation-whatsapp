'use client';
import { useRef } from 'react';
import { cn } from '@/lib/utils';

interface Props {
  /** Six characters, a space for each empty box (so clearing one box keeps the others in place). */
  value: string;
  onChange: (code: string) => void;
  /** Called once all six digits are in (typed or pasted). */
  onComplete?: (code: string) => void;
  error?: boolean;
  disabled?: boolean;
}

/** Six boxes for the emailed code: moves on as you type, back on Backspace, and takes a pasted code whole. */
export function CodeInput({ value, onChange, onComplete, error, disabled }: Props) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => (value[i] ?? '').trim());
  const emit = (next: string[]) => onChange(next.map((x) => x || ' ').join(''));

  const put = (start: number, text: string) => {
    const incoming = text.replace(/\D/g, '');
    if (!incoming) return;
    const next = [...digits];
    for (let i = 0; i < incoming.length && start + i < 6; i++) next[start + i] = incoming[i]!;
    emit(next);
    boxes.current[Math.min(5, start + incoming.length)]?.focus();
    if (next.every(Boolean)) onComplete?.(next.join(''));
  };

  return (
    <div className={cn('flex justify-between gap-2', error && 'animate-shake')} role="group" aria-label="6-digit verification code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { boxes.current[i] = el; }}
          value={d}
          disabled={disabled}
          autoFocus={i === 0}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1}`}
          maxLength={6}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) { const next = [...digits]; next[i] = ''; emit(next); return; }
            // A box holds one digit: typing next to the old one gives two characters, keep the new one.
            // Browsers that fill a one-time code put all six digits into one box: take them all.
            put(i, v.length === 2 ? (v[0] === d ? v[1]! : v[0]!) : v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !d && i > 0) {
              e.preventDefault();
              const next = [...digits];
              next[i - 1] = '';
              emit(next);
              boxes.current[i - 1]?.focus();
            } else if (e.key === 'ArrowLeft' && i > 0) boxes.current[i - 1]?.focus();
            else if (e.key === 'ArrowRight' && i < 5) boxes.current[i + 1]?.focus();
          }}
          onPaste={(e) => { e.preventDefault(); put(i, e.clipboardData.getData('text')); }}
          className={cn(
            'h-12 w-full min-w-0 rounded-xl border bg-surface text-center text-xl font-semibold tabular-nums text-default caret-brand-500 transition-all duration-200',
            'focus:-translate-y-0.5 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 sm:h-14',
            d ? 'border-brand-400 bg-brand-50/50 dark:bg-brand-900/20' : 'border-default',
            error && 'border-red-500 bg-red-50/50 dark:bg-red-950/20',
          )}
        />
      ))}
    </div>
  );
}

'use client';
import { useSyncExternalStore } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useUiStore } from '@/stores/ui-store';
import { cn } from '@/lib/utils';

type Theme = 'light' | 'dark' | 'system';
const OPTIONS: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];
const NEXT: Record<Theme, Theme> = { light: 'dark', dark: 'system', system: 'light' };

/** True only in the browser, after hydration (the saved theme is not known on the server). */
const useMounted = () => useSyncExternalStore(() => () => undefined, () => true, () => false);

/**
 * Light / dark / system switch, shared with the app (same saved setting).
 * `icon`: one button that cycles; `segmented`: three buttons side by side.
 */
export function ThemeToggle({ variant = 'icon', className }: { variant?: 'icon' | 'segmented'; className?: string }) {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const mounted = useMounted();
  const current = mounted ? theme : 'system';

  if (variant === 'segmented') {
    return (
      <div role="radiogroup" aria-label="Colour theme" className={cn('inline-flex rounded-full border border-default p-1', className)}>
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <button key={value} type="button" role="radio" aria-checked={current === value} aria-label={label} title={label} onClick={() => setTheme(value)}
            className={cn('flex h-7 w-7 items-center justify-center rounded-full transition', current === value ? 'bg-ink text-paper' : 'text-muted hover:text-default')}>
            <Icon className="h-3.5 w-3.5" />
          </button>
        ))}
      </div>
    );
  }
  const opt = OPTIONS.find((o) => o.value === current)!;
  return (
    <button type="button" onClick={() => setTheme(NEXT[current])} aria-label={`Theme: ${opt.label}. Switch to ${NEXT[current]}`} title={`Theme: ${opt.label}`}
      className={cn('flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-default', className)}>
      <opt.icon className="h-4 w-4" />
    </button>
  );
}

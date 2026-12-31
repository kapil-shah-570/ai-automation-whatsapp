'use client';
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from 'lucide-react';
import { useToastStore } from '@/stores/toast-store';
import { cn } from '@/lib/utils';

const icons = { success: CheckCircle2, error: XCircle, info: Info, warning: TriangleAlert };
const colors = { success: 'text-green-600', error: 'text-red-600', info: 'text-brand-600', warning: 'text-amber-600' };

export const Toaster = () => {
  const { toasts, dismiss } = useToastStore();
  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-[100] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
      {toasts.map((t) => {
        const Icon = icons[t.kind];
        return (
          <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'} className="pointer-events-auto flex gap-3 rounded-lg border border-default bg-surface p-3 shadow-lg">
            <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', colors[t.kind])} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{t.title}</p>
              {t.description && <p className="mt-0.5 text-xs break-words text-muted">{t.description}</p>}
            </div>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="text-muted hover:text-default"><X className="h-4 w-4" /></button>
          </div>
        );
      })}
    </div>
  );
};

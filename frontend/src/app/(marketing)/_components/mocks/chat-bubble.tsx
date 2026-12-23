import type { ReactNode } from 'react';
import { CheckCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

/** One chat message in an illustration. `note` is a small label above business replies (how it was answered). */
export function ChatBubble({ from, time, note, noteTone = 'ai', children }: { from: 'customer' | 'business'; time: string; note?: string; noteTone?: 'ai' | 'trained' | 'person'; children: ReactNode }) {
  const mine = from === 'business';
  return (
    <div className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
      {note && (
        <span className={cn('mb-1 font-mono text-[10px] uppercase tracking-[0.12em]', noteTone === 'person' ? 'text-amber-700 dark:text-amber-400' : noteTone === 'trained' ? 'text-emerald-700 dark:text-emerald-400' : 'text-[var(--color-brand-600)] dark:text-[var(--color-brand-400)]')}>{note}</span>
      )}
      <div className={cn('max-w-[85%] rounded-2xl px-3.5 py-2 text-[13px] leading-snug shadow-sm', mine ? 'rounded-br-md bg-emerald-100 text-emerald-950 dark:bg-emerald-900/50 dark:text-emerald-50' : 'rounded-bl-md bg-surface text-default dark:bg-[#1a2640]')}>
        {children}
        <span className={cn('ml-2 inline-flex translate-y-0.5 items-center gap-0.5 text-[10px]', mine ? 'text-emerald-800/70 dark:text-emerald-200/60' : 'text-muted')}>
          {time}{mine && <CheckCheck className="h-3 w-3 text-sky-600 dark:text-sky-400" />}
        </span>
      </div>
    </div>
  );
}

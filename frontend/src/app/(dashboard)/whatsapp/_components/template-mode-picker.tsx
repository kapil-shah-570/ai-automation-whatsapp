'use client';
import { ShieldCheck, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';

export type TemplateMode = 'instant' | 'meta';

const OPTIONS = [
  {
    value: 'instant' as const, icon: Zap, title: 'Ready now, no approval',
    text: 'Usable the moment you save it. Sent as a normal WhatsApp message to anyone who messaged you in the last 24 hours (replies, follow-ups, quotes).',
  },
  {
    value: 'meta' as const, icon: ShieldCheck, title: 'Send to WhatsApp for review',
    text: 'Needed to message people first or after 24 hours (campaigns, reminders). WhatsApp checks it, usually within minutes, and the status updates on its own.',
  },
];

/** Chooses how a new template works: instant (no review) or reviewed by WhatsApp. */
export function TemplateModePicker({ value, onChange, metaAvailable }: { value: TemplateMode; onChange: (v: TemplateMode) => void; metaAvailable: boolean }) {
  return (
    <div role="radiogroup" aria-label="How this template is used" className="grid gap-3 sm:grid-cols-2">
      {OPTIONS.map((o) => {
        const disabled = o.value === 'meta' && !metaAvailable;
        const active = value === o.value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={active} disabled={disabled} onClick={() => onChange(o.value)}
            className={cn('rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
              active ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/10' : 'border-default hover:bg-surface-2')}>
            <span className="flex items-center gap-2 text-sm font-medium text-default"><o.icon className="h-4 w-4 text-brand-600" />{o.title}</span>
            <span className="mt-1 block text-xs text-muted">{disabled ? 'Connect WhatsApp on the Connections page to use this.' : o.text}</span>
          </button>
        );
      })}
    </div>
  );
}

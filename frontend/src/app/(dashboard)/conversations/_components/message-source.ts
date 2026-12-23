import type { Message } from '@/types/api';

/** Who wrote a message, as the inbox labels it. The labels are for the team only: nothing is added to what the customer receives. */
export type SenderKind = 'customer' | 'ai' | 'human' | 'automated';

export const senderKind = (m: Pick<Message, 'direction' | 'source'>): SenderKind => {
  if (m.direction === 'inbound') return 'customer';
  if (m.source === 'ai') return 'ai';
  if (m.source === 'agent') return 'human';
  return 'automated'; // campaign, workflow, system, api
};

export const SENDER_STYLES: Record<SenderKind, { label: string; badge: string; bubble: string; meta: string }> = {
  customer: {
    label: 'Customer',
    badge: 'bg-slate-100 text-slate-700 ring-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-600',
    bubble: 'rounded-bl-sm bg-surface',
    meta: 'text-muted',
  },
  ai: {
    label: 'AI',
    badge: 'bg-violet-100 text-violet-800 ring-violet-300 dark:bg-violet-900/50 dark:text-violet-200 dark:ring-violet-700',
    bubble: 'rounded-br-sm bg-violet-600 text-white',
    meta: 'text-white/80',
  },
  human: {
    label: 'Human',
    badge: 'bg-blue-100 text-blue-800 ring-blue-300 dark:bg-blue-900/50 dark:text-blue-200 dark:ring-blue-700',
    bubble: 'rounded-br-sm bg-brand-600 text-white',
    meta: 'text-white/80',
  },
  automated: {
    label: 'Automated',
    badge: 'bg-amber-100 text-amber-800 ring-amber-300 dark:bg-amber-900/50 dark:text-amber-200 dark:ring-amber-700',
    bubble: 'rounded-br-sm bg-slate-700 text-white dark:bg-slate-600',
    meta: 'text-white/80',
  },
};

/** What produced an automated message, for its badge tooltip. */
export const AUTOMATED_SOURCE: Record<string, string> = { campaign: 'Campaign', workflow: 'Workflow', system: 'System', api: 'API' };

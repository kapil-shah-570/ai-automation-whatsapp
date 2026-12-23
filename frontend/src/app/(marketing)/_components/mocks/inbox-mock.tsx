import { cn } from '@/lib/utils';
import { MockFrame } from './mock-frame';

const ROWS = [
  { name: 'Sita Gurung', text: 'Can we check in early, around 10?', ch: 'WA', who: 'Front desk', tone: 'amber', time: '21:48', unread: true },
  { name: 'Arjun Thapa', text: 'Thank you, see you on Friday!', ch: 'WA', who: 'AI', tone: 'brand', time: '21:30' },
  { name: 'priya@…', text: 'Re: Group booking for 18 people', ch: 'Mail', who: 'Rohan', tone: 'gray', time: '20:12' },
  { name: 'Bikash Rai', text: '(voice) Is the pool open in winter?', ch: 'WA', who: 'AI', tone: 'brand', time: '19:55' },
  { name: 'Maya Shrestha', text: 'Photo: payment receipt', ch: 'WA', who: 'Waiting', tone: 'amber', time: '19:40', unread: true },
];
const TONE: Record<string, string> = {
  brand: 'bg-[var(--color-brand-50)] text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)]/40 dark:text-[var(--color-brand-300)]',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  gray: 'bg-surface-2 text-muted',
};

/** The shared inbox: WhatsApp and email together, each with who is handling it. Sample data. */
export function InboxMock() {
  return (
    <MockFrame title="Inbox" meta="5 open">
      <div className="flex gap-1.5 border-b border-default px-4 py-2.5 text-[11px]">
        {['All', 'Mine', 'Waiting', 'AI'].map((t, i) => <span key={t} className={cn('rounded-full px-2.5 py-1', i === 0 ? 'bg-ink text-paper' : 'text-muted')}>{t}</span>)}
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {ROWS.map((r) => (
          <li key={r.name} className="flex items-center gap-3 px-4 py-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-semibold">{r.name.slice(0, 2).toUpperCase()}</span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[13px]"><span className={cn('truncate', r.unread ? 'font-semibold' : 'font-medium')}>{r.name}</span><span className="font-mono text-[9px] uppercase tracking-wider text-muted">{r.ch}</span></p>
              <p className="truncate text-[12px] text-muted">{r.text}</p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="text-[10px] text-muted">{r.time}</span>
              <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-medium', TONE[r.tone])}>{r.who}</span>
            </div>
          </li>
        ))}
      </ul>
    </MockFrame>
  );
}

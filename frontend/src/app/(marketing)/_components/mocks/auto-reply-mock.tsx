import { cn } from '@/lib/utils';
import { MockFrame } from './mock-frame';

const ROWS = [
  { msg: 'What time is breakfast?', route: 'Trained · exact', conf: 100, tone: 'emerald' },
  { msg: 'room ko kati parcha?', route: 'AI · Room rates', conf: 92, tone: 'brand' },
  { msg: 'Can I bring my dog?', route: 'AI · House rules', conf: 81, tone: 'brand' },
  { msg: 'I want a refund for last week', route: 'Person · refund', conf: 0, tone: 'amber' },
];
const BAR: Record<string, string> = { emerald: 'bg-emerald-600', brand: 'bg-[var(--color-brand-500)]', amber: 'bg-amber-500' };

/** The auto-reply's decisions: how each message was handled and how sure it was. Sample data. */
export function AutoReplyMock() {
  return (
    <MockFrame title="Auto-reply log" meta="today">
      <div className="grid grid-cols-[1.4fr_1fr_64px] gap-3 border-b border-default px-4 py-2 font-mono text-[10px] uppercase tracking-wider text-muted">
        <span>Message</span><span>Answered by</span><span className="text-right">Sure</span>
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {ROWS.map((r) => (
          <li key={r.msg} className="grid grid-cols-[1.4fr_1fr_64px] items-center gap-3 px-4 py-3.5 text-[13px]">
            <span className="truncate">“{r.msg}”</span>
            <span className={cn('truncate text-[12px]', r.tone === 'amber' ? 'text-amber-700 dark:text-amber-400' : 'text-muted')}>{r.route}</span>
            <span className="flex flex-col items-end gap-1">
              <span className="font-mono text-[11px] tabular-nums">{r.conf ? `${r.conf}%` : '—'}</span>
              <span className="h-1 w-full overflow-hidden rounded-full bg-surface-2"><span className={cn('block h-full rounded-full', BAR[r.tone])} style={{ width: `${r.conf || 100}%`, opacity: r.conf ? 1 : 0.35 }} /></span>
            </span>
          </li>
        ))}
      </ul>
      <p className="border-t border-default px-4 py-2.5 text-[11px] text-muted">Below 70% sure, it hands over to your team.</p>
    </MockFrame>
  );
}

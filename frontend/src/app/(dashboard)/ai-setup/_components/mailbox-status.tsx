'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

interface MailboxStatus { address: string; status: string; lastCheckedAt: string | null; error: string | null; received: number; returned?: number; skipped: number; skippedBy: Record<string, number> }

/** Plain words for why an email was not put in the Inbox. */
const REASONS: Record<string, string> = {
  mailing_list: 'newsletters', bulk_precedence: 'bulk mail', system_sender: 'no-reply senders', auto_submitted: 'automatic emails',
  auto_responder: 'auto-replies', auto_reply_subject: 'out-of-office replies', delivery_report: 'bounce reports', own_address: 'sent by you',
  duplicate: 'duplicates', empty: 'empty', no_sender: 'no sender', read_error: 'could not be read', not_found: 'deleted before reading',
};

const ago = (iso: string, now: number) => {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  return s < 90 ? `${s} seconds ago` : s < 5400 ? `${Math.round(s / 60)} minutes ago` : `${Math.round(s / 3600)} hours ago`;
};

/** Shows each support mailbox: last check, emails put in the Inbox, and what was skipped (and why). */
export function MailboxStatusList() {
  const q = useQuery({ queryKey: ['email-mailboxes'], queryFn: () => api.get<MailboxStatus[]>('/email/mailboxes'), refetchInterval: 30_000, retry: false });
  if (!q.data?.length) return null;
  const now = q.dataUpdatedAt; // when the list was loaded (refreshed every 30 seconds)
  return (
    <ul className="mt-2 space-y-1.5">
      {q.data.map((b) => {
        const skipped = Object.entries(b.skippedBy).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${n} ${REASONS[k] ?? k}`);
        const stale = b.lastCheckedAt && now - new Date(b.lastCheckedAt).getTime() > 5 * 60_000;
        return (
          <li key={b.address} className="rounded-lg bg-surface-2 px-3 py-2 text-xs">
            <p className="font-medium">{b.address}</p>
            <p className="text-muted">
              {b.lastCheckedAt ? `Checked ${ago(b.lastCheckedAt, now)}` : 'Not checked yet'} · {b.received} put in the Inbox
              {!!b.returned && ` · ${b.returned} of your emails came back undelivered`}
              {b.skipped > 0 && ` · ${b.skipped} skipped${skipped.length ? ` (${skipped.join(', ')})` : ''}`}
            </p>
            {b.error && <p className="text-red-600 dark:text-red-400">{b.error}</p>}
            {!b.error && stale && <p className="text-amber-700 dark:text-amber-400">Not checked for a while: is the app&apos;s worker running and the internet connected?</p>}
          </li>
        );
      })}
      <li className="px-1 text-[11px] text-muted">Mailboxes are checked every 30 seconds. Newsletters, no-reply senders and auto-replies are skipped so the AI never answers robots.</li>
    </ul>
  );
}

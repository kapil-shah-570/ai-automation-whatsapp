'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Badge, ErrorState, Spinner } from '@/components/ui';
import { formatNumber } from '@/lib/utils';
import { useUserUsage } from '../lib/hooks';
import { DateRange, defaultRange } from './date-range';
import { SummaryCell } from './summary-cell';
import { CHANNEL_LABELS, KIND_LABELS } from '@/features/admin/lib/labels';

/** One person's WhatsApp / email sending, one stored record per day, channel and kind. */
export const UserUsage = ({ userId }: { userId: string }) => {
  const [range, setRange] = useState(defaultRange('30d'));
  const q = useUserUsage(userId, { from: range.from, to: range.to });
  const d = q.data;
  return (
    <div className="space-y-4 text-sm">
      <DateRange value={range} onChange={setRange} />
      {q.isLoading && <div className="flex justify-center py-8"><Spinner /></div>}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-default p-3"><p className="mb-1 text-xs text-muted">WhatsApp messages</p><SummaryCell s={d.totals.whatsapp} /></div>
            <div className="rounded-lg border border-default p-3"><p className="mb-1 text-xs text-muted">Emails</p><SummaryCell s={d.totals.email} readLabel="opened" /></div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted">{d.records.length} daily records</p>
            <div className="flex gap-3">
              <Link className="text-brand-600 hover:underline" href={`/messages?userId=${userId}&from=${range.from}&to=${range.to}`}>See every message</Link>
              <Link className="text-brand-600 hover:underline" href={`/sends?userId=${userId}`}>Bulk sends</Link>
            </div>
          </div>
          {d.records.length === 0 ? <p className="rounded-lg bg-surface-2 p-3 text-muted">Nothing sent in this period.</p> : (
            <div className="max-h-80 overflow-auto rounded-lg border border-default">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-surface-2 text-xs text-muted"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Channel</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Sent</th><th className="px-3 py-2 text-right">Campaigns</th></tr></thead>
                <tbody>
                  {d.records.map((r) => (
                    <tr key={r.id} className="border-t border-default" title={`Record ${r.id}`}>
                      <td className="px-3 py-2 whitespace-nowrap">{r.date}</td>
                      <td className="px-3 py-2">{CHANNEL_LABELS[r.channel]}</td>
                      <td className="px-3 py-2"><Badge tone={r.kind === 'bulk' ? 'blue' : 'gray'}>{KIND_LABELS[r.kind] ?? r.kind}</Badge></td>
                      <td className="px-3 py-2"><SummaryCell s={r} readLabel={r.channel === 'email' ? 'opened' : 'read'} /></td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.campaigns)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
};

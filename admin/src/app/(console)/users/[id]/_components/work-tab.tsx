'use client';
import { useState } from 'react';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Card, Select } from '@/components/ui';
import { DateRange, defaultRange, type DateRangeValue } from '@/features/admin/components/date-range';
import { SentCell } from '@/features/admin/components/sent-cell';
import { useAccountWork } from '@/features/admin/lib/hooks';
import { hours } from '@/features/admin/lib/labels';
import type { AccountDetail, AccountWork, Work, WorkPeriod } from '@/features/admin/lib/types';
import { cn, formatDate, formatNumber } from '@/lib/utils';

type Row = AccountWork['rows'][number];
const TOTALS: { key: keyof AccountDetail['totals']; label: string }[] = [{ key: 'today', label: 'Today' }, { key: 'week', label: 'This week' }, { key: 'month', label: 'This month' }, { key: 'year', label: 'This year' }, { key: 'all', label: 'All time' }];
const PERIODS: { key: WorkPeriod; label: string; preset: string }[] = [{ key: 'day', label: 'Each day', preset: '30d' }, { key: 'week', label: 'Each week', preset: '90d' }, { key: 'month', label: 'Each month', preset: '365d' }, { key: 'year', label: 'Each year', preset: '' }];
const CHARTS: { key: keyof Work; label: string }[] = [{ key: 'emails', label: 'Emails sent' }, { key: 'whatsapp', label: 'WhatsApp sent' }, { key: 'leadsFound', label: 'Leads found' }, { key: 'contactsAdded', label: 'Contacts added' }];

const rowLabel = (start: string, period: WorkPeriod) => {
  const at = (opts: Intl.DateTimeFormatOptions) => formatDate(`${start}T00:00:00Z`, { timeZone: 'UTC', ...opts });
  if (period === 'year') return start.slice(0, 4);
  if (period === 'month') return at({ month: 'long', year: 'numeric' });
  return `${period === 'week' ? 'Week of ' : ''}${at({ dateStyle: 'medium' })}`;
};
const empty = ({ start: _start, ...w }: Row) => Object.values(w).every((n) => !n);
const num = (n: number) => <span className={cn('tabular-nums', !n && 'text-muted')}>{formatNumber(n)}</span>;

/** How much this person did: totals, then one row per day, week, month or year. */
export function WorkTab({ account }: { account: AccountDetail }) {
  const [period, setPeriod] = useState<WorkPeriod>('day');
  const [range, setRange] = useState<DateRangeValue>(defaultRange('30d'));
  const [chart, setChart] = useState<keyof Work>('emails');
  const q = useAccountWork(account.id, { from: range.from, to: range.to, period });
  const shown = q.data?.period ?? period;
  const rows = q.data?.rows ?? [];
  const max = Math.max(1, ...rows.map((r) => r[chart]));

  const choose = (key: WorkPeriod) => {
    const preset = PERIODS.find((p) => p.key === key)!.preset;
    setPeriod(key);
    setRange(preset ? defaultRange(preset) : { preset: 'custom', from: account.firstDay, to: account.today });
  };

  const columns: Column<Row>[] = [
    { key: 'when', header: 'When', cell: (r) => <span className="font-medium whitespace-nowrap">{rowLabel(r.start, shown)}</span> },
    { key: 'emails', header: 'Emails sent', cell: (r) => <SentCell sent={r.emails} notSent={r.emailsNotSent} waiting={r.emailsWaiting} /> },
    { key: 'wa', header: 'WhatsApp sent', cell: (r) => <SentCell sent={r.whatsapp} notSent={r.whatsappNotSent} waiting={r.whatsappWaiting} /> },
    { key: 'searches', header: 'Lead searches', cell: (r) => num(r.leadSearches) },
    { key: 'leads', header: 'Leads found', cell: (r) => num(r.leadsFound) },
    { key: 'contacts', header: 'Contacts added', cell: (r) => num(r.contactsAdded) },
    { key: 'bulk', header: 'Bulk sends', cell: (r) => num(r.bulkSends) },
    { key: 'files', header: 'Files imported', cell: (r) => num(r.fileImports) },
    { key: 'time', header: 'Time used', cell: (r) => <span className="whitespace-nowrap tabular-nums">{r.minutes ? hours(r.minutes) : '—'}</span> },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {TOTALS.map(({ key, label }) => {
          const t = account.totals[key];
          return (
            <Card key={key} className="p-4 text-sm">
              <p className="mb-2 font-medium">{label}</p>
              <dl className="space-y-1">
                {([['Emails', t.emails], ['WhatsApp', t.whatsapp], ['Leads found', t.leadsFound], ['Contacts added', t.contactsAdded]] as const).map(([l, v]) => (
                  <div key={l} className="flex justify-between gap-2"><dt className="text-muted">{l}</dt><dd className="font-semibold tabular-nums">{formatNumber(v)}</dd></div>
                ))}
              </dl>
            </Card>
          );
        })}
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-default p-4">
          <Select aria-label="Show per" className="w-36" value={period} onChange={(e) => choose(e.target.value as WorkPeriod)}>
            {PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </Select>
          <DateRange value={range} onChange={setRange} />
          <Select aria-label="Chart" className="ml-auto w-44" value={chart} onChange={(e) => setChart(e.target.value as keyof Work)}>
            {CHARTS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </Select>
        </div>
        {rows.length > 1 && (
          <div className="border-b border-default p-4">
            <div className="flex h-32 items-end gap-0.5" role="img" aria-label={`${CHARTS.find((c) => c.key === chart)!.label}, oldest to newest`}>
              {[...rows].reverse().map((r) => (
                <div key={r.start} className="group relative min-w-0 flex-1">
                  <div className="rounded-t bg-brand-500/80 group-hover:bg-brand-600" style={{ height: `${(r[chart] / max) * 116 + (r[chart] ? 4 : 1)}px` }} />
                  <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded bg-gray-900 px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block">{rowLabel(r.start, shown)}: {formatNumber(r[chart])}</div>
                </div>
              ))}
            </div>
          </div>
        )}
        <DataTable columns={columns} rows={q.data && rows.filter((r) => !empty(r))} rowKey={(r) => r.start} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()}
          empty={<p className="p-6 text-center text-sm text-muted">Nothing done in this period.</p>} />
      </Card>
      <p className="text-xs text-muted">Dates follow {account.timezone}. Times with nothing done are left out of the table. Bulk sends count for the person who started them.</p>
    </div>
  );
}

'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Download, History, Mail, MessageCircle, Send } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { StatCard } from '@/components/shared/stat-card';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, Select } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api, downloadFile } from '@/lib/api-client';
import { formatNumber, formatPercent, timeAgo, toQuery } from '@/lib/utils';
import { useAdminOverview, useUsage } from '@/features/admin/lib/hooks';
import type { UsagePerson, UsageReport } from '@/features/admin/lib/types';
import { DateRange, defaultRange } from '@/features/admin/components/date-range';
import { SummaryCell } from '@/features/admin/components/summary-cell';
import { KIND_LABELS } from '@/features/admin/lib/labels';

type Day = UsageReport['daily'][number];
const PAGE = 31;

export default function UsagePage() {
  const router = useRouter();
  const team = useAdminOverview().data?.team ?? [];
  const [range, setRange] = useState(defaultRange('30d'));
  const [userId, setUserId] = useState('');
  const [channel, setChannel] = useState('');
  const [shown, setShown] = useState(PAGE);
  const filters = { from: range.from, to: range.to, userId: userId || undefined, channel: channel || undefined };
  const q = useUsage(filters);
  const d = q.data;

  const rebuild = useMutationToast(() => api.post('/admin/usage/rebuild'), { success: 'Rebuilding history from every message ever sent. This can take a few minutes.', invalidate: [['admin-usage']] });
  const exporting = useMutationToast(() => downloadFile(`/admin/usage/export${toQuery({ from: range.from, to: range.to, userId: userId || undefined })}`, `usage-${range.from}-to-${range.to}.csv`));

  const people: Column<UsagePerson>[] = [
    { key: 'name', header: 'Person', cell: (p) => <div><p className="font-medium">{p.name}</p><p className="text-xs text-muted">{p.userEmail ?? (p.userId === 'automation' ? 'Workflows, AI replies and system messages' : '')}</p></div> },
    { key: 'whatsapp', header: 'WhatsApp', cell: (p) => <SummaryCell s={p.whatsapp} /> },
    { key: 'email', header: 'Email', cell: (p) => <SummaryCell s={p.email} readLabel="opened" /> },
    { key: 'bulk', header: 'Bulk sends', cell: (p) => p.bulk.total ? <span className="tabular-nums">{formatNumber(p.bulk.total)} <span className="text-xs text-muted">in {p.campaigns} campaign{p.campaigns === 1 ? '' : 's'}</span></span> : <span className="text-muted">—</span> },
    { key: 'direct', header: 'Direct / chat', cell: (p) => <span className="tabular-nums">{p.direct.total ? formatNumber(p.direct.total) : '—'}</span> },
    { key: 'days', header: 'Active days', cell: (p) => <span className="tabular-nums">{p.activeDays}</span> },
  ];
  const dayCols: Column<Day>[] = [
    { key: 'date', header: 'Date', cell: (r) => <span className="whitespace-nowrap font-medium">{new Date(`${r.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}</span> },
    { key: 'wa', header: 'WhatsApp', cell: (r) => <SummaryCell s={r.whatsapp} /> },
    { key: 'em', header: 'Email', cell: (r) => <SummaryCell s={r.email} readLabel="opened" /> },
    { key: 'all', header: 'Total', cell: (r) => <span className="tabular-nums">{r.whatsapp.total + r.email.total ? formatNumber(r.whatsapp.total + r.email.total) : '—'}</span> },
  ];

  const rate = (n: number, of: number) => (of ? `${formatPercent(n / of, 0)}` : undefined);
  return (
    <>
      <PageHeader
        title="Sending & usage"
        description="Every WhatsApp message and email, counted per day and per person. Bulk sends count for the person who launched them. Records are kept for every date."
        actions={<>
          <Button variant="outline" loading={exporting.isPending} onClick={() => exporting.mutate(undefined)}><Download className="h-4 w-4" /> Export CSV</Button>
          <Button variant="outline" loading={rebuild.isPending} onClick={() => rebuild.mutate(undefined)}><History className="h-4 w-4" /> Rebuild history</Button>
        </>}
      />
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-4">
        <DateRange value={range} onChange={(v) => { setRange(v); setShown(PAGE); }} />
        <Select aria-label="Person" className="w-52" value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">Everyone</option>
          <option value="automation">Automations & AI</option>
          {team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
        </Select>
        <Select aria-label="Channel" className="w-40" value={channel} onChange={(e) => setChannel(e.target.value)}>
          <option value="">Both channels</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option>
        </Select>
      </Card>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="WhatsApp messages" icon={<MessageCircle className="h-4 w-4" />} value={d?.totals.whatsapp.total} hint={d && rate(d.totals.whatsapp.delivered, d.totals.whatsapp.total) && `${rate(d.totals.whatsapp.delivered, d.totals.whatsapp.total)} delivered · ${formatNumber(d.totals.whatsapp.read)} read`} />
        <StatCard label="Emails" icon={<Mail className="h-4 w-4" />} value={d?.totals.email.total} hint={d && rate(d.totals.email.delivered, d.totals.email.total) && `${rate(d.totals.email.delivered, d.totals.email.total)} delivered · ${formatNumber(d.totals.email.read)} opened`} />
        <StatCard label="Failed or blocked" value={d ? d.totals.whatsapp.failed + d.totals.email.failed + d.totals.whatsapp.blocked + d.totals.email.blocked : undefined} hint={d && `${formatNumber(d.totals.whatsapp.queued + d.totals.email.queued)} still waiting`} />
        <StatCard label="Bulk sends" icon={<Send className="h-4 w-4" />} value={d?.byKind.bulk?.total ?? (d ? 0 : undefined)} hint={d && <span>{Object.entries(d.byKind).filter(([k]) => k !== 'bulk').map(([k, s]) => `${formatNumber(s.total)} ${KIND_LABELS[k]?.toLowerCase() ?? k}`).join(' · ')}</span>} />
      </div>

      <h2 className="mb-2 text-lg font-semibold">By person</h2>
      <div className="mb-6">
        <DataTable columns={people} rows={d?.users} rowKey={(p) => p.userId} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()}
          onRowClick={(p) => router.push(`/messages?userId=${p.userId}&from=${range.from}&to=${range.to}`)}
          empty={<p className="p-6 text-center text-sm text-muted">Nothing was sent in this period.</p>} />
      </div>

      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-lg font-semibold">Day by day</h2>
        {d && <p className="text-xs text-muted">Days in {d.timezone} · {d.daily.length} days</p>}
      </div>
      <DataTable columns={dayCols} rows={d?.daily.slice(0, shown)} rowKey={(r) => r.date} loading={q.isLoading} error={q.error}
        onRowClick={(r) => router.push(`/messages?from=${r.date}&to=${r.date}${userId ? `&userId=${userId}` : ''}${channel ? `&channel=${channel}` : ''}`)} />
      {d && d.daily.length > shown && <div className="mt-3 flex justify-center"><Button variant="outline" size="sm" onClick={() => setShown(shown + PAGE * 3)}>Show older days ({d.daily.length - shown} more)</Button></div>}

      {d && (
        <p className="mt-6 text-xs text-muted">
          {d.history.backfilledAt
            ? <>History is complete{d.history.since ? <> back to {d.history.since}</> : null}. Last updated {timeAgo(d.history.lastRollupAt)}; recent days refresh every hour as delivery and read receipts come in.</>
            : <Badge tone="yellow" className="!whitespace-normal">Building history from older messages in the background…</Badge>}
          {' '}<Link className="text-brand-600 hover:underline" href="/sends">See bulk sends</Link> · <Link className="text-brand-600 hover:underline" href="/messages">See every message</Link>
        </p>
      )}
    </>
  );
}

'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Card, Select, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, formatNumber, formatPercent } from '@/lib/utils';
import { useAdminOverview } from '@/features/admin/lib/hooks';
import type { BulkSend } from '@/features/admin/lib/types';
import { CHANNEL_LABELS } from '@/features/admin/lib/labels';

/** Every bulk send with its delivery summary. */
export function SendsView() {
  const router = useRouter();
  const sp = useSearchParams();
  const team = useAdminOverview().data?.team ?? [];
  const list = usePagedList<BulkSend>('admin-sends', '/admin/sends', { userId: sp.get('userId') ?? undefined }, 25);

  const columns: Column<BulkSend>[] = [
    { key: 'name', header: 'Campaign', cell: (c) => <div><p className="font-medium">{c.name}</p><p className="text-xs text-muted">{CHANNEL_LABELS[c.channel]} · {c.purpose}</p></div> },
    { key: 'by', header: 'Sent by', cell: (c) => <div><p>{c.sentBy?.fullName ?? 'Deleted user'}</p>{c.approvedBy && <p className="text-xs text-muted">approved by {c.approvedBy.fullName}</p>}</div> },
    { key: 'at', header: 'Launched', cell: (c) => <span className="whitespace-nowrap text-muted">{formatDateTime(c.launchedAt)}</span> },
    { key: 'audience', header: 'Audience', cell: (c) => <span className="tabular-nums">{formatNumber(c.stats?.targeted ?? c.audienceSize ?? 0)}</span> },
    {
      key: 'result', header: 'Result',
      cell: (c) => {
        const s = c.stats ?? {};
        const sent = (s.sent ?? 0) + (s.delivered ?? 0) + (s.read ?? 0);
        return (
          <div className="whitespace-nowrap text-xs">
            <p className="text-sm tabular-nums">{formatNumber(sent)} sent</p>
            <p className="text-muted">{sent ? formatPercent(((s.delivered ?? 0) + (s.read ?? 0)) / sent, 0) : '—'} delivered · {formatNumber(s.read ?? 0)} {c.channel === 'email' ? 'opened' : 'read'}
              {(s.failed ?? 0) > 0 && <span className="text-red-600"> · {formatNumber(s.failed)} failed</span>}
              {(s.blocked ?? 0) > 0 && <> · {formatNumber(s.blocked)} skipped</>}
            </p>
          </div>
        );
      },
    },
    { key: 'status', header: 'Status', cell: (c) => <div className="space-y-1"><StatusBadge status={c.status} />{c.lastError && <Badge tone="red">Error</Badge>}</div> },
  ];

  return (
    <Card>
      <div className="flex flex-wrap gap-3 border-b border-default p-4">
        <Select aria-label="Person" className="w-52" value={String(list.params.userId ?? '')} onChange={(e) => list.set({ userId: e.target.value })}>
          <option value="">Everyone</option>
          {team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
        </Select>
        <Select aria-label="Channel" className="w-40" value={String(list.params.channel ?? '')} onChange={(e) => list.set({ channel: e.target.value })}>
          <option value="">Both channels</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option>
        </Select>
        <Select aria-label="Status" className="w-40" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}>
          <option value="">Any status</option>
          {['running', 'paused', 'completed', 'cancelled', 'failed'].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
        </Select>
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(c) => c._id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()}
        meta={list.meta} onPageChange={list.setPage} onRowClick={(c) => router.push(`/messages?campaignId=${c._id}`)}
        empty={<p className="p-6 text-center text-sm text-muted">No bulk sends yet.</p>} />
    </Card>
  );
}

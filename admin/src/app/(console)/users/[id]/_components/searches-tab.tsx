'use client';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Card } from '@/components/ui';
import { LEAD_SOURCES } from '@/features/admin/lib/labels';
import type { AdminLeadSearch } from '@/features/admin/lib/types';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, formatNumber } from '@/lib/utils';

/** What this person searched for in the Lead Finder, where, when and how much was found. */
export function SearchesTab({ userId }: { userId: string }) {
  const list = usePagedList<AdminLeadSearch & { radiusKm?: number; center?: { label?: string } }>('admin-account-searches', `/admin/accounts/${userId}/searches`, {}, 25);
  const columns: Column<NonNullable<typeof list.rows>[number]>[] = [
    { key: 'when', header: 'Date and time', cell: (s) => <span className="whitespace-nowrap">{formatDateTime(s.createdAt)}</span> },
    { key: 'topic', header: 'Topic', cell: (s) => <span className="font-medium">{s.keyword}</span> },
    { key: 'where', header: 'Address', cell: (s) => <div><p>{s.location}</p>{s.center?.label && s.center.label !== s.location && <p className="max-w-sm truncate text-xs text-muted" title={s.center.label}>{s.center.label}</p>}</div> },
    { key: 'radius', header: 'Distance', cell: (s) => <span className="whitespace-nowrap">{s.radiusKm ? `${s.radiusKm} km` : '—'}</span> },
    { key: 'source', header: 'Source', cell: (s) => <Badge>{LEAD_SOURCES[s.source] ?? s.source}</Badge> },
    { key: 'found', header: 'Leads found', cell: (s) => <span className="tabular-nums">{formatNumber(s.progress.found)}</span> },
    { key: 'status', header: 'Status', cell: (s) => <Badge tone={s.status === 'failed' ? 'red' : s.status === 'done' ? 'green' : 'blue'}>{s.status}</Badge> },
  ];
  return (
    <Card>
      <DataTable columns={columns} rows={list.rows} rowKey={(s) => s._id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} meta={list.meta} onPageChange={list.setPage}
        empty={<p className="p-6 text-center text-sm text-muted">No lead searches yet.</p>} />
    </Card>
  );
}

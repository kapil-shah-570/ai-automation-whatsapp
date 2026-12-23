'use client';
import { PageHeader } from '@/components/shared/page-header';
import { SearchInput } from '@/components/shared/search-input';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Card, Input } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime } from '@/lib/utils';

interface AuditLog { _id: string; action: string; resourceType: string; resourceId?: string; actorEmail?: string; ip?: string; metadata?: Record<string, unknown>; createdAt: string }

export default function AuditLogsPage() {
  const list = usePagedList<AuditLog>('audit-logs', '/audit-logs', {}, 30);
  const columns: Column<AuditLog>[] = [
    { key: 'createdAt', header: 'Time', cell: (l) => <span className="whitespace-nowrap text-muted">{formatDateTime(l.createdAt)}</span> },
    { key: 'actor', header: 'Actor', cell: (l) => l.actorEmail ?? <span className="text-muted">System</span> },
    { key: 'action', header: 'Action', cell: (l) => <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{l.action}</code> },
    { key: 'resource', header: 'Resource', cell: (l) => <span className="text-muted">{l.resourceType}{l.resourceId ? ` · ${l.resourceId.slice(-6)}` : ''}</span> },
    { key: 'meta', header: 'Details', cell: (l) => l.metadata ? <span className="line-clamp-1 max-w-xs text-xs text-muted" title={JSON.stringify(l.metadata)}>{JSON.stringify(l.metadata)}</span> : null },
    { key: 'ip', header: 'IP', cell: (l) => <span className="text-xs text-muted">{l.ip}</span> },
  ];
  return (
    <RequirePermission permission="audit:read">
      <PageHeader title="Audit logs" description="Security-relevant actions performed in your organization." />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-default p-4">
          <SearchInput value={String(list.params.search ?? '')} onChange={(search) => list.set({ search })} placeholder="Search action or actor" />
          <label className="flex items-center gap-2 text-sm text-muted">From <Input type="date" className="w-40" onChange={(e) => list.set({ from: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm text-muted">To <Input type="date" className="w-40" onChange={(e) => list.set({ to: e.target.value ? `${e.target.value}T23:59:59` : '' })} /></label>
        </div>
        <DataTable columns={columns} rows={list.rows} rowKey={(l) => l._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} />
      </Card>
    </RequirePermission>
  );
}

'use client';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Card, CardHeader, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime } from '@/lib/utils';

interface Log { _id: string; provider: string; action: string; success: boolean; message?: string; createdAt: string }

export function IntegrationLogs() {
  const list = usePagedList<Log>('integration-logs', '/integrations/logs');
  const columns: Column<Log>[] = [
    { key: 'createdAt', header: 'Time', cell: (l) => <span className="text-xs whitespace-nowrap text-muted">{formatDateTime(l.createdAt)}</span> },
    { key: 'provider', header: 'Provider', cell: (l) => l.provider },
    { key: 'action', header: 'Action', cell: (l) => <code className="text-xs">{l.action}</code> },
    { key: 'success', header: 'Result', cell: (l) => <StatusBadge status={l.success ? 'success' : 'failed'} /> },
    { key: 'message', header: 'Message', cell: (l) => <span className="line-clamp-2 text-xs text-muted">{l.message}</span> },
  ];
  return (
    <Card className="mt-8">
      <CardHeader title="Integration logs" description="Connection tests, provider errors and sync activity (secrets are never logged)." />
      <DataTable columns={columns} rows={list.rows} rowKey={(l) => l._id} loading={list.isFetching} error={list.error} meta={list.meta} onPageChange={list.setPage} />
    </Card>
  );
}

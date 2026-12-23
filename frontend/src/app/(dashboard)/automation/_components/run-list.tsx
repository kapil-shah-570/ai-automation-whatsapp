'use client';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Button, Card, Select } from '@/components/ui';
import { RunStatusBadge } from './run-status-badge';
import { TRIGGER_LABELS } from '@/components/automation/workflow-meta';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, timeAgo, titleCase } from '@/lib/utils';
import type { WorkflowRun } from '@/types/api';

export const RunList = () => {
  const router = useRouter();
  const list = usePagedList<WorkflowRun>('automation-runs', '/automation/runs');
  const columns: Column<WorkflowRun>[] = [
    { key: 'status', header: 'Status', cell: (r) => <RunStatusBadge status={r.status} /> },
    { key: 'workflow', header: 'Workflow', cell: (r) => <span className="font-medium">{r.workflowName} <span className="text-xs text-muted">v{r.version}</span></span> },
    { key: 'customer', header: 'Customer', cell: (r) => r.customerId?.fullName ?? <span className="text-muted">—</span> },
    { key: 'trigger', header: 'Trigger', cell: (r) => <span className="text-xs">{TRIGGER_LABELS[r.trigger.type] ?? titleCase(r.trigger.type)}</span> },
    { key: 'error', header: 'Last step / error', cell: (r) => <span className={`line-clamp-1 text-xs ${r.error ? 'text-red-600' : ''}`}>{r.error ?? (r.lastStep ? `${r.lastStep.name ?? r.lastStep.stepId} · ${r.lastStep.status}` : '—')}</span> },
    { key: 'started', header: 'Started', cell: (r) => <span className="text-xs text-muted" title={formatDateTime(r.startedAt)}>{timeAgo(r.startedAt)}</span> },
  ];
  return (
    <Card>
      <div className="flex gap-2 border-b border-default p-4">
        <Select className="w-48" aria-label="Status" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}>
          <option value="">All statuses</option>{['running', 'waiting', 'waiting_approval', 'completed', 'failed', 'cancelled'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
        </Select>
        <Button variant="ghost" onClick={() => list.refetch()} aria-label="Refresh"><RefreshCw className="h-4 w-4" /></Button>
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(r) => r._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={(r) => router.push(`/automation/runs/${r._id}`)} empty="No runs yet." />
    </Card>
  );
};

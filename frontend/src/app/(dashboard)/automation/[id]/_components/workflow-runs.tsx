'use client';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { Button, Card, Select } from '@/components/ui';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TRIGGER_LABELS } from '@/components/automation/workflow-meta';
import { RunStatusBadge } from '../../_components/run-status-badge';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, timeAgo, titleCase } from '@/lib/utils';
import type { WorkflowRun } from '@/types/api';

export const WorkflowRuns = ({ workflowId }: { workflowId: string }) => {
  const router = useRouter();
  const list = usePagedList<WorkflowRun>('workflow-runs', '/automation/runs', { workflowId });
  const columns: Column<WorkflowRun>[] = [
    { key: 'status', header: 'Status', cell: (r) => <RunStatusBadge status={r.status} /> },
    { key: 'customer', header: 'Customer', cell: (r) => r.customerId?.fullName ?? <span className="text-muted">—</span> },
    { key: 'trigger', header: 'Trigger', cell: (r) => <span className="text-xs">{TRIGGER_LABELS[r.trigger.type] ?? titleCase(r.trigger.type)}</span> },
    { key: 'step', header: 'Last step', cell: (r) => <span className="text-xs">{r.lastStep ? `${r.lastStep.name ?? r.lastStep.stepId} · ${r.lastStep.status}` : '—'}</span> },
    { key: 'version', header: 'Ver.', cell: (r) => `v${r.version}` },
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

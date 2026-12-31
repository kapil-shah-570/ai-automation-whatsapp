'use client';
import { useRouter } from 'next/navigation';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Card, Input, Select, StatusBadge } from '@/components/ui';
import { TRIGGER_LABELS } from '@/components/automation/workflow-meta';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatNumber, timeAgo, titleCase } from '@/lib/utils';
import type { Workflow } from '@/types/api';

export const WorkflowList = () => {
  const router = useRouter();
  const list = usePagedList<Workflow>('workflows', '/automation/workflows');
  const columns: Column<Workflow>[] = [
    { key: 'name', header: 'Workflow', cell: (w) => <div><p className="font-medium">{w.name}</p><p className="line-clamp-1 text-xs text-muted">{w.description}</p></div> },
    { key: 'trigger', header: 'Trigger', cell: (w) => <span className="text-xs">{TRIGGER_LABELS[w.triggerType ?? w.draftTrigger ?? ''] ?? '—'}</span> },
    { key: 'status', header: 'Status', cell: (w) => <StatusBadge status={w.status} /> },
    { key: 'version', header: 'Version', cell: (w) => (w.publishedVersion ? <Badge tone="blue">v{w.publishedVersion}</Badge> : <span className="text-xs text-muted">draft</span>) },
    { key: 'runs', header: 'Runs (ok / failed)', cell: (w) => <span className="text-xs">{formatNumber(w.stats.runs)} ({formatNumber(w.stats.completed)} / <span className={w.stats.failed ? 'text-red-600' : ''}>{formatNumber(w.stats.failed)}</span>)</span> },
    { key: 'last', header: 'Last run', cell: (w) => <span className="text-xs text-muted">{w.stats.lastRunAt ? timeAgo(w.stats.lastRunAt) : '—'}</span> },
  ];
  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-default p-4 max-sm:[&>select]:w-[calc(50%-0.375rem)]">
        <Input className="w-56" placeholder="Search workflows…" aria-label="Search" onChange={(e) => list.set({ search: e.target.value })} />
        <Select className="w-40" aria-label="Status" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}>
          <option value="">Not archived</option>{['draft', 'active', 'paused', 'archived'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
        </Select>
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(w) => w._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={(w) => router.push(`/automation/${w._id}`)} empty="No workflows yet. Start from a template or create one." />
    </Card>
  );
};

'use client';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw, Trash2 } from 'lucide-react';
import { Button, Card, CardHeader, StatusBadge } from '@/components/ui';
import { DataTable, type Column } from '@/components/tables/data-table';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatDateTime } from '@/lib/utils';

interface FailedJob { _id: string; queue: string; jobName: string; error: string; attemptsMade: number; status: string; createdAt: string }
interface QueueStat { name: string; counts: Record<string, number> }

export const FailedJobsPanel = () => {
  const queues = useQuery({ queryKey: ['queues'], queryFn: () => api.get<QueueStat[]>('/jobs/queues'), refetchInterval: 10_000 });
  const list = usePagedList<FailedJob>('failed-jobs', '/jobs/failed', { status: 'failed' });
  const retry = useMutationToast((id: string) => api.post(`/jobs/failed/${id}/retry`), { success: 'Job re-queued', invalidate: [['failed-jobs']] });
  const discard = useMutationToast((id: string) => api.post(`/jobs/failed/${id}/discard`), { success: 'Job discarded', invalidate: [['failed-jobs']] });
  const columns: Column<FailedJob>[] = [
    { key: 'createdAt', header: 'Failed at', cell: (j) => <span className="whitespace-nowrap text-muted">{formatDateTime(j.createdAt)}</span> },
    { key: 'job', header: 'Job', cell: (j) => <span><b>{j.queue}</b> / {j.jobName}</span> },
    { key: 'error', header: 'Error', cell: (j) => <span className="line-clamp-2 max-w-md text-xs text-red-600" title={j.error}>{j.error}</span> },
    { key: 'attempts', header: 'Attempts', cell: (j) => j.attemptsMade },
    { key: 'status', header: 'Status', cell: (j) => <StatusBadge status={j.status} /> },
    { key: 'actions', header: '', cell: (j) => j.status === 'failed' && <div className="flex justify-end gap-1"><Button size="sm" variant="outline" onClick={() => retry.mutate(j._id)}><RotateCcw className="h-3.5 w-3.5" /> Retry</Button><Button size="sm" variant="ghost" onClick={() => discard.mutate(j._id)} aria-label="Discard"><Trash2 className="h-3.5 w-3.5" /></Button></div> },
  ];
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Queues" description="Live BullMQ queue depth (refreshes every 10s)." />
        <div className="grid grid-cols-2 gap-px bg-[var(--border)] sm:grid-cols-5">
          {queues.data?.map((q) => (
            <div key={q.name} className="bg-surface p-3 text-sm">
              <p className="font-medium capitalize">{q.name}</p>
              <p className="text-xs text-muted">{q.counts.waiting ?? 0} waiting · {q.counts.active ?? 0} active · {q.counts.delayed ?? 0} delayed</p>
              {!!q.counts.failed && <p className="text-xs text-red-600">{q.counts.failed} failed attempts</p>}
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <CardHeader title="Dead-letter jobs" description="Jobs that exhausted all retries. Retrying enqueues them once more." />
        <DataTable columns={columns} rows={list.rows} rowKey={(j) => j._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} />
      </Card>
    </div>
  );
};

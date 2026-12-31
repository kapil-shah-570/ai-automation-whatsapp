'use client';
import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { EmptyState, Tabs } from '@/components/ui';
import { DataTable } from '@/components/tables/data-table';
import { usePagedList } from '@/hooks/use-paged-list';
import { api } from '@/lib/api-client';
import { toQuery } from '@/lib/utils';
import type { HistoryCounts, HistoryMessage } from '@/types/api';
import { HistoryFilters } from './history-filters';
import { historyColumns } from './history-columns';

const GROUP_OF: Record<string, string> = { done: 'done', sent: 'done', delivered: 'done', read: 'done', pending: 'pending', queued: 'pending', pending_approval: 'pending', problem: 'problem', failed: 'problem', blocked: 'problem', arrived: 'done', returned: 'problem', not_sent: 'problem' };

/** Every single message, with Sent / Pending / Problems tabs and filters. */
export function MessageList({ channel, initial }: { channel?: 'whatsapp' | 'email'; initial?: Record<string, unknown> }) {
  const list = usePagedList<HistoryMessage>('message-history', '/messaging/history', { ...initial, ...(channel ? { channel } : {}) }, 25);
  const { page: _p, limit: _l, status, ...filters } = list.params;
  const counts = useQuery({
    queryKey: ['message-history', 'counts', filters], queryFn: () => api.get<HistoryCounts>(`/messaging/history/counts${toQuery(filters)}`),
    refetchInterval: (q) => (q.state.data?.pending ? 10_000 : false),
  });
  const c = counts.data;
  return (
    <>
      <Tabs className="mb-4" value={status ? GROUP_OF[String(status)] ?? '' : 'all'} onChange={(k) => list.set({ status: k === 'all' ? undefined : k })} items={[
        { key: 'all', label: 'All', count: c?.all },
        { key: 'done', label: 'Sent', count: c?.done },
        { key: 'pending', label: 'Pending', count: c?.pending },
        { key: 'problem', label: 'Problems', count: c?.problem },
      ]} />
      <div className="mb-4"><HistoryFilters params={list.params} set={list.set} showChannel={!channel} /></div>
      <DataTable
        columns={historyColumns} rows={list.rows} rowKey={(m) => m._id} loading={list.isLoading} error={list.error} onRetry={list.refetch}
        meta={list.meta} onPageChange={list.setPage}
        empty={<EmptyState icon={<History className="h-6 w-6" />} title="No messages here" description="No message matches this choice. Messages you send and receive appear here." />}
      />
    </>
  );
}

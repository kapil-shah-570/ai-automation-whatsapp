'use client';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Button, Card, EmptyState, ErrorState, PageLoader, Select, Tabs } from '@/components/ui';
import { Pagination } from '@/components/tables/data-table';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { cn, timeAgo } from '@/lib/utils';
import type { Notification } from '@/types/api';

const ICONS = { info: Info, success: CheckCircle2, warning: TriangleAlert, error: AlertCircle };
const COLORS = { info: 'text-brand-600', success: 'text-green-600', warning: 'text-amber-600', error: 'text-red-600' };

export default function NotificationsPage() {
  const list = usePagedList<Notification>('notifications', '/notifications', { unread: 'false' });
  const qc = useQueryClient();
  const refresh = () => { qc.invalidateQueries({ queryKey: ['notifications'] }); };
  const readAll = useMutationToast(() => api.post('/notifications/read-all'), { success: 'All marked as read', onSuccess: refresh });
  const read = useMutationToast((id: string) => api.post(`/notifications/${id}/read`), { onSuccess: refresh });
  return (
    <>
      <PageHeader title="Notifications" description="Approvals, campaign updates, failures, and system alerts." actions={<Button variant="outline" onClick={() => readAll.mutate(undefined)}>Mark all read</Button>} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-2">
          <Tabs items={[{ key: 'false', label: 'All' }, { key: 'true', label: 'Unread' }]} value={String(list.params.unread)} onChange={(unread) => list.set({ unread })} className="border-0" />
          <Select className="w-44" aria-label="Category" value={String(list.params.category ?? '')} onChange={(e) => list.set({ category: e.target.value })}>
            <option value="">All categories</option>{['approvals', 'campaigns', 'failures', 'integrations', 'conversations', 'system'].map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </div>
        {list.isLoading ? <PageLoader /> : list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : !list.rows?.length ? <EmptyState title="You're all caught up" /> : (
          <ul className="divide-y divide-[var(--border)] border-t border-default">
            {list.rows.map((n) => {
              const Icon = ICONS[n.severity];
              const body = (
                <div className={cn('flex gap-3 px-5 py-3 hover:bg-surface-2/60', !n.readAt && 'bg-brand-50/40 dark:bg-brand-900/10')}>
                  <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', COLORS[n.severity])} />
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm', !n.readAt && 'font-semibold')}>{n.title}</p>
                    {n.body && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{n.body}</p>}
                    <p className="mt-0.5 text-xs text-muted">{n.category} · {timeAgo(n.createdAt)}</p>
                  </div>
                  {!n.readAt && <span className="mt-2 h-2 w-2 rounded-full bg-brand-600" aria-label="Unread" />}
                </div>
              );
              return <li key={n._id} onClick={() => !n.readAt && read.mutate(n._id)}>{n.link ? <Link href={n.link}>{body}</Link> : body}</li>;
            })}
          </ul>
        )}
        {list.meta && <Pagination meta={list.meta} onPageChange={list.setPage} />}
      </Card>
    </>
  );
}

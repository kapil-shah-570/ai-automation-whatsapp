'use client';
import { useInfiniteQuery } from '@tanstack/react-query';
import { MessageCircle, MousePointerClick, UserRound } from 'lucide-react';
import { Button, EmptyState, ErrorState, Spinner } from '@/components/ui';
import { api } from '@/lib/api-client';
import { formatDateTime } from '@/lib/utils';
import { mainAppUrl } from '@/lib/main-app';
import type { ActivityItem, UserActivity } from '../lib/types';

const ICONS = { action: MousePointerClick, customer: UserRound, message: MessageCircle };
const KIND_LABEL = { action: 'Action', customer: 'Contact', message: 'Message' };

/** Everything one person did, newest first, with "Load more". */
export const ActivityFeed = ({ userId }: { userId: string }) => {
  const q = useInfiniteQuery({
    queryKey: ['admin-activity', userId],
    queryFn: ({ pageParam }) => api.get<UserActivity>(`/admin/users/${userId}/activity?limit=30${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: '' as string,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
  if (q.isLoading) return <div className="flex justify-center p-6"><Spinner /></div>;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const items: ActivityItem[] = q.data?.pages.flatMap((p) => p.items) ?? [];
  if (!items.length) return <EmptyState title="No activity yet" description="Actions, contact notes and messages sent by this person will show here." />;
  return (
    <div>
      <ol className="space-y-3">
        {items.map((i, n) => {
          const Icon = ICONS[i.kind];
          const body = (
            <div className="flex gap-3 text-sm">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted"><Icon className="h-3.5 w-3.5" /></span>
              <div className="min-w-0">
                <p className="font-medium first-letter:uppercase">{i.title}</p>
                {i.detail && <p className="line-clamp-2 text-xs break-words text-muted">{i.detail}</p>}
                <p className="mt-0.5 text-xs text-muted">{KIND_LABEL[i.kind]} · {formatDateTime(i.at)}</p>
              </div>
            </div>
          );
          return <li key={`${i.at}-${n}`}>{i.link ? <a href={mainAppUrl(i.link)} target="_blank" rel="noreferrer" className="block rounded-lg hover:bg-surface-2">{body}</a> : body}</li>;
        })}
      </ol>
      {q.hasNextPage && <Button variant="outline" size="sm" className="mt-4" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>Load more</Button>}
    </div>
  );
};

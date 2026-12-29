'use client';
import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { FileText, MessageCircle, MousePointerClick, UserRound } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Select, Spinner } from '@/components/ui';
import { api } from '@/lib/api-client';
import { formatDateTime, toQuery } from '@/lib/utils';
import { mainAppUrl } from '@/lib/main-app';
import type { ActivityItem, UserActivity } from '../lib/types';

const ICONS = { action: MousePointerClick, customer: UserRound, message: MessageCircle, page: FileText };
const KIND_LABEL = { action: 'Action', customer: 'Contact', message: 'Message', page: 'Page' };

/** Everything one person did, newest first, with "Load more". `base` picks the list: own team, or signups (platform owner). */
export const ActivityFeed = ({ userId, base = '/admin/users' }: { userId: string; base?: '/admin/users' | '/admin/signups' | '/admin/accounts' }) => {
  const [kind, setKind] = useState('');
  const q = useInfiniteQuery({
    queryKey: ['admin-activity', base, userId, kind],
    queryFn: ({ pageParam }) => api.get<UserActivity>(`${base}/${userId}/activity${toQuery({ limit: 30, before: pageParam, kind })}`),
    initialPageParam: '' as string,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
  const items: ActivityItem[] = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div>
      <div className="mb-4 w-52"><Select aria-label="Show" value={kind} onChange={(e) => setKind(e.target.value)}>
        <option value="">Everything</option>
        <option value="action">Actions and sign-ins</option>
        <option value="customer">Contacts</option>
        <option value="message">Messages sent</option>
        <option value="page">Pages opened</option>
      </Select></div>
      {q.isLoading && <div className="flex justify-center p-6"><Spinner /></div>}
      {q.error && <ErrorState error={q.error} onRetry={q.refetch} />}
      {q.data && !items.length && <EmptyState title="Nothing recorded" description="Sign-ins, actions, contacts, messages and pages opened by this person will show here." />}
      <ol className="space-y-3">
        {items.map((i, n) => {
          const Icon = ICONS[i.kind];
          const body = (
            <div className="flex gap-3 text-sm">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted"><Icon className="h-3.5 w-3.5" /></span>
              <div className="min-w-0">
                <p className="font-medium first-letter:uppercase">{i.title}{i.failed && <Badge tone="red" className="ml-2">Not successful</Badge>}</p>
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

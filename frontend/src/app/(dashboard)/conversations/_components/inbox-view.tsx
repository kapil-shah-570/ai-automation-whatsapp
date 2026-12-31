'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, ShieldAlert, User as UserIcon } from 'lucide-react';
import { EmptyState, ErrorState, PageLoader, Select, Spinner, Tabs } from '@/components/ui';
import { SearchInput } from '@/components/shared/search-input';
import { RequirePermission } from '@/components/layout/require-permission';
import { usePendingEscalations } from '@/components/layout/escalation-alarm';
import { useRealtime } from '@/hooks/use-realtime';
import { api } from '@/lib/api-client';
import { cn, timeAgo, toQuery } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';
import type { Conversation } from '@/types/api';
import { ChannelIcon } from './channel-icon';
import { Thread } from './thread';

const PAGE = 40;
/** Busy inboxes get many events a second: refresh the list at most this often. */
const REFRESH_EVERY_MS = 1500;

export function InboxView() {
  const router = useRouter();
  const selected = useSearchParams().get('id');
  const qc = useQueryClient();
  const me = useAuthStore((s) => s.me);
  const [filters, setFilters] = useState<Record<string, string>>({ status: 'open' });
  const list = useInfiniteQuery({
    queryKey: ['conversations', filters],
    queryFn: ({ pageParam }) => api.list<Conversation>(`/conversations${toQuery({ ...filters, limit: PAGE, page: pageParam })}`),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.page < last.meta.pages ? last.meta.page + 1 : undefined),
  });
  // Pages are offsets in a list that keeps re-sorting as messages arrive: show each conversation once.
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (list.data?.pages ?? []).flatMap((p) => p.data).filter((c) => (seen.has(c._id) ? false : (seen.add(c._id), true)));
  }, [list.data]);
  const total = list.data?.pages[0]?.meta.total ?? 0;

  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (pending.current) clearTimeout(pending.current); }, []);
  const onEvent = useCallback((event: string) => {
    if (!event.startsWith('conversation.') && event !== 'message.created' && event !== 'realtime.connected') return;
    if (pending.current) return;
    pending.current = setTimeout(() => { pending.current = null; void qc.invalidateQueries({ queryKey: ['conversations'] }); }, REFRESH_EVERY_MS);
  }, [qc]);
  useRealtime(onEvent);

  const sentinel = useRef<HTMLLIElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage || isFetchingNextPage) return;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) void fetchNextPage(); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  const alerts = usePendingEscalations();
  const alerting = useMemo(() => new Set((alerts.data ?? []).map((a) => a.conversationId)), [alerts.data]);
  const setView = (v: string) => {
    const { unread: _u, escalated: _e, assignedTo: _a, mode: _m, ...rest } = filters;
    setFilters({ ...rest, view: v, ...(v === 'unread' ? { unread: 'true' } : v === 'escalated' ? { escalated: 'true' } : v === 'mine' ? { assignedTo: me?.user.id ?? '' } : v === 'ai' ? { mode: 'ai' } : v === 'human' ? { mode: 'human' } : {}) });
  };
  return (
    <RequirePermission permission="conversations:read">
      <div className="-mx-4 -my-6 flex h-[calc(100dvh-3.5rem)] sm:-mx-6">
        <aside className={cn('flex w-full flex-col border-r border-default bg-surface md:w-80 lg:w-96', selected && 'hidden md:flex')}>
          <div className="space-y-2 border-b border-default p-3">
            <SearchInput value={filters.search ?? ''} onChange={(search) => setFilters({ ...filters, search })} placeholder="Search customers" />
            <div className="flex gap-2">
              <Select aria-label="Channel" className="h-8 w-32 text-xs" value={filters.channel ?? ''} onChange={(e) => { const { channel: _c, ...rest } = filters; setFilters(e.target.value ? { ...rest, channel: e.target.value } : rest); }}>
                <option value="">All channels</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option>
              </Select>
              <Select aria-label="Filter" className="h-8 text-xs" value={filters.view ?? ''} onChange={(e) => setView(e.target.value)}>
                <option value="">All</option><option value="unread">Unread</option><option value="escalated">Needs human</option><option value="mine">Assigned to me</option><option value="ai">AI handling</option><option value="human">Human handling</option>
              </Select>
            </div>
            {alerting.size > 0 && filters.view !== 'escalated' && (
              <button onClick={() => setView('escalated')} className="flex w-full items-center gap-2 rounded-lg bg-red-600 px-3 py-1.5 text-left text-xs font-medium text-white hover:bg-red-700">
                <ShieldAlert className="h-3.5 w-3.5 animate-pulse" />{alerting.size} conversation{alerting.size === 1 ? '' : 's'} need{alerting.size === 1 ? 's' : ''} a human: show
              </button>
            )}
          </div>
          <Tabs items={[{ key: 'open', label: 'Open' }, { key: 'pending', label: 'Pending' }, { key: 'closed', label: 'Closed' }]} value={filters.status} onChange={(status) => setFilters({ ...filters, status })} className="px-2" />
          {!!total && <p className="border-b border-default px-3 py-1 text-[11px] text-muted">{items.length < total ? `${items.length} of ${total} conversations` : `${total} conversation${total === 1 ? '' : 's'}`}</p>}
          <ul className="flex-1 overflow-y-auto">
            {list.isLoading ? <PageLoader /> : list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : !items.length ? <EmptyState title="No conversations" description="Customer WhatsApp messages and emails appear here." /> : <>
              {items.map((c) => {
                const esc = !!c.escalated?.at;
                const ringing = alerting.has(c._id) || (esc && !c.escalated?.acknowledgedAt);
                return (
                  <li key={c._id}>
                    <button onClick={() => router.replace(`/conversations?id=${c._id}`)} className={cn(
                      'flex w-full gap-3 border-b border-l-4 border-default px-3 py-3 text-left hover:bg-surface-2',
                      esc ? 'border-l-red-500' : 'border-l-transparent',
                      selected === c._id ? (esc ? 'bg-red-100 dark:bg-red-950/50' : 'bg-brand-50 dark:bg-brand-900/20') : esc && 'bg-red-50/70 dark:bg-red-950/30',
                    )}>
                      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-semibold">{c.customerId?.fullName?.[0]?.toUpperCase()}<span className="absolute -right-1 -bottom-1 rounded-full bg-surface p-0.5"><ChannelIcon channel={c.channel} className="h-3 w-3" /></span></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2"><span className={cn('truncate text-sm', c.unreadCount > 0 && 'font-semibold')}>{c.customerId?.fullName}</span><span className="shrink-0 text-[11px] text-muted">{timeAgo(c.lastMessageAt)}</span></span>
                        {esc && (
                          <span className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
                            <ShieldAlert className={cn('h-3 w-3 shrink-0', ringing && 'animate-pulse')} />Human assistance required
                          </span>
                        )}
                        <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                          {c.mode === 'ai' ? <Bot className="h-3 w-3 shrink-0 text-violet-600" /> : <UserIcon className="h-3 w-3 shrink-0 text-blue-600" />}
                          <span className="truncate">{c.lastDirection === 'outbound' ? 'You: ' : ''}{c.lastMessagePreview}</span>
                          {c.unreadCount > 0 && <span className={cn('ml-auto rounded-full px-1.5 text-[10px] text-white', esc ? 'bg-red-600' : 'bg-brand-600')}>{c.unreadCount}</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              <li ref={sentinel} className="flex h-10 items-center justify-center text-xs text-muted">{isFetchingNextPage ? <Spinner className="h-4 w-4" /> : !hasNextPage && items.length > PAGE ? 'All conversations loaded' : null}</li>
            </>}
          </ul>
        </aside>
        <section className={cn('flex min-w-0 flex-1 flex-col', !selected && 'hidden md:flex')}>
          {selected ? <Thread key={selected} id={selected} onBack={() => router.replace('/conversations')} /> : <EmptyState title="Select a conversation" />}
        </section>
      </div>
    </RequirePermission>
  );
}

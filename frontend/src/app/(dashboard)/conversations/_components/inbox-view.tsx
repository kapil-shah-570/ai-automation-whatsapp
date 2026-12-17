'use client';
import { useCallback, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, ShieldAlert, User as UserIcon } from 'lucide-react';
import { EmptyState, ErrorState, PageLoader, Select, Tabs } from '@/components/ui';
import { SearchInput } from '@/components/shared/search-input';
import { RequirePermission } from '@/components/layout/auth-guard';
import { useRealtime } from '@/hooks/use-realtime';
import { api } from '@/lib/api-client';
import { cn, timeAgo, toQuery } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';
import type { Conversation } from '@/types/api';
import { ChannelIcon } from './channel-icon';
import { Thread } from './thread';

export function InboxView() {
  const router = useRouter();
  const selected = useSearchParams().get('id');
  const qc = useQueryClient();
  const me = useAuthStore((s) => s.me);
  const [filters, setFilters] = useState<Record<string, string>>({ status: 'open' });
  const list = useQuery({ queryKey: ['conversations', filters], queryFn: () => api.list<Conversation>(`/conversations${toQuery({ ...filters, limit: 50 })}`) });
  const onEvent = useCallback((event: string, data: unknown) => {
    const d = data as { conversationId?: string };
    if (event.startsWith('conversation.') || event.startsWith('message.')) qc.invalidateQueries({ queryKey: ['conversations'] });
    if (d?.conversationId) { qc.invalidateQueries({ queryKey: ['messages', d.conversationId] }); qc.invalidateQueries({ queryKey: ['conversation', d.conversationId] }); }
  }, [qc]);
  useRealtime(onEvent);
  return (
    <RequirePermission permission="conversations:read">
      <div className="-mx-4 -my-6 flex h-[calc(100vh-3.5rem)] sm:-mx-6">
        <aside className={cn('flex w-full flex-col border-r border-default bg-surface md:w-80 lg:w-96', selected && 'hidden md:flex')}>
          <div className="space-y-2 border-b border-default p-3">
            <SearchInput value={filters.search ?? ''} onChange={(search) => setFilters({ ...filters, search })} placeholder="Search customers" />
            <div className="flex gap-2">
              <Select aria-label="Channel" className="h-8 w-32 text-xs" value={filters.channel ?? ''} onChange={(e) => { const { channel: _c, ...rest } = filters; setFilters(e.target.value ? { ...rest, channel: e.target.value } : rest); }}>
                <option value="">All channels</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option>
              </Select>
              <Select aria-label="Filter" className="h-8 text-xs" value={filters.view ?? ''} onChange={(e) => {
                const v = e.target.value;
                const { unread: _u, escalated: _e, assignedTo: _a, mode: _m, ...rest } = filters;
                setFilters({ ...rest, view: v, ...(v === 'unread' ? { unread: 'true' } : v === 'escalated' ? { escalated: 'true' } : v === 'mine' ? { assignedTo: me?.user.id ?? '' } : v === 'ai' ? { mode: 'ai' } : v === 'human' ? { mode: 'human' } : {}) });
              }}>
                <option value="">All</option><option value="unread">Unread</option><option value="escalated">Needs human</option><option value="mine">Assigned to me</option><option value="ai">AI handling</option><option value="human">Human handling</option>
              </Select>
            </div>
          </div>
          <Tabs items={[{ key: 'open', label: 'Open' }, { key: 'pending', label: 'Pending' }, { key: 'closed', label: 'Closed' }]} value={filters.status} onChange={(status) => setFilters({ ...filters, status })} className="px-2" />
          <ul className="flex-1 overflow-y-auto">
            {list.isLoading ? <PageLoader /> : list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : !list.data?.data.length ? <EmptyState title="No conversations" description="Customer WhatsApp messages and emails appear here." /> :
              list.data.data.map((c) => (
                <li key={c._id}>
                  <button onClick={() => router.replace(`/conversations?id=${c._id}`)} className={cn('flex w-full gap-3 border-b border-default px-3 py-3 text-left hover:bg-surface-2', selected === c._id && 'bg-brand-50 dark:bg-brand-900/20')}>
                    <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-semibold">{c.customerId?.fullName?.[0]?.toUpperCase()}<span className="absolute -right-1 -bottom-1 rounded-full bg-surface p-0.5"><ChannelIcon channel={c.channel} className="h-3 w-3" /></span></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2"><span className={cn('truncate text-sm', c.unreadCount > 0 && 'font-semibold')}>{c.customerId?.fullName}</span><span className="shrink-0 text-[11px] text-muted">{timeAgo(c.lastMessageAt)}</span></span>
                      <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                        {c.escalated?.at && <ShieldAlert className="h-3 w-3 shrink-0 text-amber-600" />}
                        {c.mode === 'ai' ? <Bot className="h-3 w-3 shrink-0" /> : <UserIcon className="h-3 w-3 shrink-0" />}
                        <span className="truncate">{c.lastDirection === 'outbound' ? 'You: ' : ''}{c.lastMessagePreview}</span>
                        {c.unreadCount > 0 && <span className="ml-auto rounded-full bg-brand-600 px-1.5 text-[10px] text-white">{c.unreadCount}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </aside>
        <section className={cn('flex min-w-0 flex-1 flex-col', !selected && 'hidden md:flex')}>
          {selected ? <Thread id={selected} onBack={() => router.replace('/conversations')} /> : <EmptyState title="Select a conversation" />}
        </section>
      </div>
    </RequirePermission>
  );
}

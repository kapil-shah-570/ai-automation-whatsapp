'use client';
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, Mail, MessageCircle, Users } from 'lucide-react';
import { Badge, EmptyState, Tabs } from '@/components/ui';
import { DataTable, type Column } from '@/components/tables/data-table';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, formatNumber } from '@/lib/utils';
import type { HistoryPerson, PeopleShow } from '@/types/api';
import { HistoryFilters } from './history-filters';

const TABS: { key: PeopleShow; label: string; help: string }[] = [
  { key: 'needs_reply', label: 'Needs your reply', help: 'They wrote last and nobody has answered yet. Resolved chats are left out.' },
  { key: 'replied', label: 'They replied', help: 'People who wrote back after you messaged them.' },
  { key: 'no_reply', label: 'No reply yet', help: 'You messaged them and nothing came back.' },
  { key: 'waiting', label: 'Waiting to send', help: 'They have messages that have not gone out yet.' },
  { key: 'problem', label: 'Problems', help: 'The last message to them did not go out.' },
];

const columns: Column<HistoryPerson>[] = [
  { key: 'who', header: 'Contact', cell: (p) => (
    <span className="flex items-start gap-2">
      {p.channel === 'whatsapp' ? <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-green-600" aria-label="WhatsApp" /> : <Mail className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" aria-label="Email" />}
      {p.customer ? <Link href={`/customers/${p.customer._id}`} className="hover:underline"><span className="font-medium">{p.customer.fullName}</span><span className="block text-xs text-muted">{p.channel === 'email' ? p.customer.email : p.customer.phone}</span></Link> : <span className="text-muted">Deleted contact</span>}
    </span>
  ) },
  { key: 'state', header: 'Status', cell: (p) => (
    <span className="flex flex-wrap gap-1">
      {p.needs_reply && <Badge tone="red">Needs your reply</Badge>}
      {p.replied && !p.needs_reply && <Badge tone="green">Replied</Badge>}
      {p.no_reply && <Badge tone="gray">No reply yet</Badge>}
      {p.waiting > 0 && <Badge tone="yellow">{formatNumber(p.waiting)} waiting to send</Badge>}
      {p.problem && <Badge tone="red">Not sent</Badge>}
    </span>
  ) },
  { key: 'counts', header: 'Messages', className: 'whitespace-nowrap', cell: (p) => <span className="text-sm">{formatNumber(p.sent)} sent · {formatNumber(p.received)} received</span> },
  { key: 'last', header: 'Last message', cell: (p) => p.last && (
    <span className="flex items-start gap-1.5">
      {p.last.direction === 'inbound' ? <ArrowDownLeft className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-label="From customer" /> : <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-label="Sent by us" />}
      <span className="min-w-0"><span className="line-clamp-2">{p.last.text}</span>{p.problem && p.last.error && <span className="block max-w-xs text-xs text-red-700 dark:text-red-400">{p.last.error}</span>}</span>
    </span>
  ) },
  { key: 'when', header: 'When', className: 'whitespace-nowrap', cell: (p) => <span className="text-xs text-muted">{formatDateTime(p.lastAt)}</span> },
  { key: 'open', header: '', cell: (p) => <Link href={`/conversations?id=${p.conversationId}`} className="text-sm font-medium whitespace-nowrap text-brand-600 hover:underline">{p.needs_reply ? 'Reply' : 'Open chat'}</Link> },
];

/** One line per person: who needs a reply, who answered, who did not, and what is still waiting. */
export function PeopleList({ channel, initial }: { channel?: 'whatsapp' | 'email'; initial?: Record<string, unknown> }) {
  const list = usePagedList<HistoryPerson>('message-people', '/messaging/people', { channel: channel ?? initial?.channel, importId: initial?.importId }, 25);
  const counts = (list.meta as unknown as { counts?: Record<PeopleShow | 'all', number> } | undefined)?.counts;
  const show = list.params.show as PeopleShow | undefined;
  return (
    <>
      <Tabs className="mb-2" value={show ?? 'all'} onChange={(k) => list.set({ show: k === 'all' ? undefined : k })} items={[{ key: 'all', label: 'Everyone', count: counts?.all }, ...TABS.map((t) => ({ key: t.key, label: t.label, count: counts?.[t.key] }))]} />
      <p className="mb-4 text-xs text-muted">{TABS.find((t) => t.key === show)?.help ?? 'Everyone you messaged or heard from. A person can be in more than one group.'}</p>
      <div className="mb-4"><HistoryFilters params={list.params} set={list.set} showChannel={!channel} people /></div>
      <DataTable columns={columns} rows={list.rows} rowKey={(p) => p.id} loading={list.isLoading} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage}
        empty={<EmptyState icon={<Users className="h-6 w-6" />} title="Nobody here" description={show ? 'No one is in this group right now.' : 'People you message, and people who write to you, appear here.'} />} />
    </>
  );
}

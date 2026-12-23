'use client';
import { useState } from 'react';
import { SearchInput } from '@/components/shared/search-input';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Card, Select } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, formatNumber } from '@/lib/utils';
import type { PageMeta } from '@/types/api';
import { STATUS_LABEL, STATUS_TONE, TOPIC_LABEL } from '../_lib/labels';
import type { ContactMessage, ContactStatus } from '../_lib/types';
import { MessageModal } from './message-modal';

const STATUSES: ContactStatus[] = ['new', 'replied', 'closed'];

/** Contact form messages with status tabs, search and a detail view. */
export function WebsiteMessagesView() {
  const list = usePagedList<ContactMessage>('website-messages', '/website/messages', {}, 25);
  const [open, setOpen] = useState<ContactMessage | null>(null);
  const counts = (list.meta as (PageMeta & { counts?: Record<string, number> }) | undefined)?.counts ?? {};
  const status = list.params.status as ContactStatus | undefined;

  const columns: Column<ContactMessage>[] = [
    { key: 'from', header: 'From', cell: (m) => <div><p className={m.status === 'new' ? 'font-semibold' : 'font-medium'}>{m.name}</p><p className="text-xs text-muted">{m.email}{m.company ? ` · ${m.company}` : ''}</p></div> },
    { key: 'topic', header: 'Topic', cell: (m) => <Badge>{TOPIC_LABEL[m.topic]}</Badge> },
    { key: 'message', header: 'Message', cell: (m) => <p className="line-clamp-2 max-w-md text-sm text-muted">{m.message}</p> },
    { key: 'when', header: 'Received', cell: (m) => <span className="whitespace-nowrap text-muted">{formatDateTime(m.createdAt)}</span> },
    { key: 'status', header: 'Status', cell: (m) => <Badge tone={STATUS_TONE[m.status]}>{STATUS_LABEL[m.status]}</Badge> },
    { key: 'open', header: '', className: 'text-right', cell: (m) => <button type="button" onClick={() => setOpen(m)} className="text-sm font-medium text-brand-600 hover:underline">Open</button> },
  ];

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-default p-4">
        <div className="flex gap-1 rounded-lg bg-surface-2 p-1" role="tablist" aria-label="Status">
          {[undefined, ...STATUSES].map((s) => (
            <button key={s ?? 'all'} type="button" role="tab" aria-selected={status === s} onClick={() => list.set({ status: s })}
              className={`rounded-md px-3 py-1 text-sm ${status === s ? 'bg-surface font-medium shadow-sm' : 'text-muted hover:text-default'}`}>
              {s ? STATUS_LABEL[s] : 'All'}{s && counts[s] ? <span className="ml-1.5 tabular-nums text-xs text-muted">{counts[s]}</span> : null}
            </button>
          ))}
        </div>
        <Select aria-label="Topic" className="w-44" value={String(list.params.topic ?? '')} onChange={(e) => list.set({ topic: e.target.value || undefined })}>
          <option value="">All topics</option>
          {Object.entries(TOPIC_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <div className="w-64"><SearchInput value={String(list.params.search ?? '')} onChange={(v) => list.set({ search: v || undefined })} placeholder="Search name, email, text…" /></div>
        {list.meta && <span className="ml-auto text-sm text-muted">{formatNumber(list.meta.total)} messages</span>}
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(m) => m._id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} meta={list.meta} onPageChange={list.setPage}
        empty={<p className="p-6 text-center text-sm text-muted">No messages from the website yet.</p>} />
      {open && <MessageModal message={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}

'use client';
import Link from 'next/link';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Card, Input, Select, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, titleCase } from '@/lib/utils';
import type { Message } from '@/types/api';

export function MessagesTab() {
  const list = usePagedList<Message>('email-messages', '/email/messages');
  const columns: Column<Message>[] = [
    { key: 'createdAt', header: 'Time', cell: (m) => <span className="text-xs whitespace-nowrap text-muted">{formatDateTime(m.createdAt)}</span> },
    { key: 'customer', header: 'Recipient', cell: (m) => typeof m.customerId === 'object' ? <Link className="hover:underline" href={`/customers/${m.customerId._id}`}>{m.customerId.fullName}</Link> : '—' },
    { key: 'subject', header: 'Subject', cell: (m) => <span className="line-clamp-1 max-w-sm text-sm">{m.subject}</span> },
    { key: 'source', header: 'Source', cell: (m) => <span className="text-xs">{m.source}</span> },
    { key: 'status', header: 'Status', cell: (m) => <div><StatusBadge status={m.status === 'read' ? 'opened' : m.status} />{m.error?.message && <p className="mt-0.5 max-w-56 text-[11px] text-red-600">{m.error.message}</p>}</div> },
  ];
  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-default p-4">
        <Input className="w-56" placeholder="Search subject…" onChange={(e) => list.set({ search: e.target.value })} aria-label="Search" />
        <Select className="w-40" aria-label="Status" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}>
          <option value="">All statuses</option>{['queued', 'sent', 'delivered', 'read', 'failed', 'blocked', 'cancelled'].map((s) => <option key={s} value={s}>{s === 'read' ? 'Opened (est.)' : titleCase(s)}</option>)}
        </Select>
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(m) => m._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} empty="No emails yet." />
    </Card>
  );
}

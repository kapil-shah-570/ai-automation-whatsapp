'use client';
import Link from 'next/link';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Card, Select, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, titleCase } from '@/lib/utils';
import type { Message } from '@/types/api';

export function MessagesTab() {
  const list = usePagedList<Message>('wa-messages', '/whatsapp/messages');
  const columns: Column<Message>[] = [
    { key: 'createdAt', header: 'Time', cell: (m) => <span className="text-xs whitespace-nowrap text-muted">{formatDateTime(m.createdAt)}</span> },
    { key: 'customer', header: 'Customer', cell: (m) => typeof m.customerId === 'object' ? <Link className="hover:underline" href={`/customers/${m.customerId._id}`}>{m.customerId.fullName}</Link> : '—' },
    { key: 'direction', header: 'Dir.', cell: (m) => <Badge tone={m.direction === 'inbound' ? 'purple' : 'blue'}>{m.direction}</Badge> },
    { key: 'body', header: 'Content', cell: (m) => <span className="line-clamp-2 max-w-sm text-xs">{m.type === 'template' ? `[template] ${m.template?.name}` : m.body ?? `[${m.type}]`}</span> },
    { key: 'source', header: 'Source', cell: (m) => <span className="text-xs">{m.source}</span> },
    { key: 'status', header: 'Status', cell: (m) => <div><StatusBadge status={m.status} />{m.error?.message && <p className="mt-0.5 max-w-48 text-[11px] text-red-600">{m.error.message}</p>}</div> },
  ];
  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-default p-4">
        <Select className="w-40" aria-label="Status" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}>
          <option value="">All statuses</option>{['queued', 'sent', 'delivered', 'read', 'failed', 'blocked', 'received'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
        </Select>
        <Select className="w-36" aria-label="Direction" value={String(list.params.direction ?? '')} onChange={(e) => list.set({ direction: e.target.value })}><option value="">Both directions</option><option value="inbound">Inbound</option><option value="outbound">Outbound</option></Select>
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(m) => m._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} />
    </Card>
  );
}

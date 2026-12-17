'use client';
import Link from 'next/link';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Card, CardHeader, Select, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, titleCase } from '@/lib/utils';

interface Recipient { _id: string; status: string; error?: { code?: string; message?: string }; sentAt?: string; deliveredAt?: string; readAt?: string; customerId?: { _id: string; fullName: string; email?: string; phone?: string } | null; createdAt: string }

export function Recipients({ id }: { id: string }) {
  const list = usePagedList<Recipient>(`campaign-recipients-${id}`, `/campaigns/${id}/recipients`);
  const columns: Column<Recipient>[] = [
    { key: 'customer', header: 'Customer', cell: (r) => r.customerId ? <Link href={`/customers/${r.customerId._id}`} className="hover:underline">{r.customerId.fullName}</Link> : '—' },
    { key: 'addr', header: 'Contact', cell: (r) => <span className="text-xs text-muted">{r.customerId?.email ?? r.customerId?.phone}</span> },
    { key: 'status', header: 'Status', cell: (r) => <div><StatusBadge status={r.status} />{r.error?.message && <p className="mt-0.5 max-w-56 text-[11px] text-red-600">{r.error.message}</p>}</div> },
    { key: 'sentAt', header: 'Sent', cell: (r) => <span className="text-xs text-muted">{r.sentAt ? formatDateTime(r.sentAt) : '—'}</span> },
  ];
  return (
    <Card>
      <CardHeader title="Recipients" actions={<Select className="w-40" aria-label="Status" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}><option value="">All</option>{['queued', 'sent', 'delivered', 'read', 'failed', 'blocked', 'cancelled'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>} />
      <DataTable columns={columns} rows={list.rows} rowKey={(r) => r._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} empty="No messages yet." />
    </Card>
  );
}

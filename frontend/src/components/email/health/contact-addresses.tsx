'use client';
import Link from 'next/link';
import { DataTable, type Column } from '@/components/tables/data-table';
import { usePagedList } from '@/hooks/use-paged-list';
import type { Customer } from '@/types/api';
import { AddressBadge } from './address-badge';
import { FixAddressButton } from './fix-address-button';
import { addressOf } from './health-api';

/** The contacts behind one of the numbers, each with the reason. */
export function ContactAddresses({ status, canWrite }: { status: string; canWrite: boolean }) {
  const list = usePagedList<Customer>('contact-addresses', '/customers', { emailStatus: status, sort: '-createdAt' }, 10);
  const columns: Column<Customer>[] = [
    { key: 'who', header: 'Contact', cell: (c) => <div className="min-w-40"><Link href={`/customers/${c._id}`} className="font-medium hover:underline">{c.fullName}</Link><p className="text-xs text-muted">{c.email}</p></div> },
    { key: 'status', header: 'Email', cell: (c) => <AddressBadge check={c.emailCheck} /> },
    { key: 'why', header: 'Why', cell: (c) => <p className="max-w-96 text-xs text-muted">{c.emailCheck?.reason ?? addressOf(c.emailCheck).help}</p> },
    { key: 'fix', header: '', cell: (c) => canWrite && c.emailCheck?.suggestion ? <FixAddressButton customerId={c._id} suggestion={c.emailCheck.suggestion} /> : null },
  ];
  return <DataTable columns={columns} rows={list.rows} rowKey={(c) => c._id} loading={list.isLoading} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} empty="No contacts here." />;
}

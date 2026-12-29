'use client';
import { Download } from 'lucide-react';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Button, Card, Input, Select, StatusBadge } from '@/components/ui';
import { KIND_LABELS } from '@/features/admin/lib/labels';
import type { AccountDetail, AccountMessage, Channel } from '@/features/admin/lib/types';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { usePagedList } from '@/hooks/use-paged-list';
import { downloadFile } from '@/lib/api-client';
import { mainAppUrl } from '@/lib/main-app';
import { formatDateTime, formatNumber, toQuery } from '@/lib/utils';

/** Every email or WhatsApp message this person sent: when, to whom, about what and the result. */
export function MessagesTab({ account, channel }: { account: AccountDetail; channel: Channel }) {
  const list = usePagedList<AccountMessage>('admin-account-messages', `/admin/accounts/${account.id}/messages`, { channel }, 50);
  const p = list.params;
  const exporting = useMutationToast(() => downloadFile(`/admin/messages/export${toQuery({ userId: account.id, channel, from: p.from, to: p.to, status: p.status, kind: p.kind })}`, `${channel}-${account.fullName.replace(/[^\w.-]+/g, '-')}.csv`));
  const email = channel === 'email';

  const columns: Column<AccountMessage>[] = [
    { key: 'at', header: 'Date and time', cell: (m) => <span className="whitespace-nowrap">{formatDateTime(m.createdAt)}</span> },
    ...(account.ownOrganization ? [
      { key: 'to', header: 'To', cell: (m: AccountMessage) => m.customerId
        ? <a href={mainAppUrl(`/customers/${m.customerId._id}`)} target="_blank" rel="noreferrer" className="hover:underline"><p className="font-medium">{m.customerId.fullName}</p><p className="text-xs text-muted">{email ? m.customerId.email : m.customerId.phone}</p></a>
        : <span className="text-muted">Deleted contact</span> },
      { key: 'topic', header: email ? 'Topic' : 'Message', cell: (m: AccountMessage) => (
        <div className="max-w-md">
          <p className="truncate">{m.subject ?? (m.template?.name ? `Template: ${m.template.name}` : m.body) ?? '—'}</p>
          {m.subject && m.body && <p className="truncate text-xs text-muted">{m.body}</p>}
          {m.error?.message && <p className="truncate text-xs text-red-600" title={m.error.message}>{m.error.message}</p>}
        </div>
      ) },
    ] : []),
    { key: 'kind', header: 'Type', cell: (m) => <div><p className="whitespace-nowrap">{KIND_LABELS[m.kind] ?? m.kind}</p>{m.campaignId?.name && <p className="text-xs text-muted">{m.campaignId.name}</p>}</div> },
    { key: 'status', header: 'Result', cell: (m) => <div><StatusBadge status={m.status === 'read' && email ? 'opened' : m.status} /><p className="mt-0.5 text-xs whitespace-nowrap text-muted">{formatDateTime(m.readAt ?? m.deliveredAt ?? m.failedAt ?? m.sentAt)}</p></div> },
  ];

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-default p-4">
        <Input aria-label="From" type="date" className="w-40" value={String(p.from ?? '')} onChange={(e) => list.set({ from: e.target.value })} />
        <span className="text-sm text-muted">to</span>
        <Input aria-label="To" type="date" className="w-40" value={String(p.to ?? '')} onChange={(e) => list.set({ to: e.target.value })} />
        <Select aria-label="Result" className="w-40" value={String(p.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}>
          <option value="">Any result</option>
          <option value="queued">Waiting</option><option value="sent">Sent</option><option value="delivered">Delivered</option><option value="read">{email ? 'Opened' : 'Read'}</option>
          <option value="failed">Failed</option><option value="blocked">Blocked</option><option value="cancelled">Cancelled</option><option value="pending_approval">Awaiting approval</option>
        </Select>
        <Select aria-label="Type" className="w-40" value={String(p.kind ?? '')} onChange={(e) => list.set({ kind: e.target.value })}>
          <option value="">Any type</option><option value="bulk">{KIND_LABELS.bulk}</option><option value="direct">{KIND_LABELS.direct}</option>
        </Select>
        {list.meta && <span className="text-sm text-muted">{formatNumber(list.meta.total)} {email ? 'emails' : 'messages'}</span>}
        {account.ownOrganization && <Button variant="outline" className="ml-auto" loading={exporting.isPending} onClick={() => exporting.mutate(undefined)}><Download className="h-4 w-4" /> Export CSV</Button>}
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(m) => m._id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} meta={list.meta} onPageChange={list.setPage}
        empty={<p className="p-6 text-center text-sm text-muted">No {email ? 'emails' : 'WhatsApp messages'} match.</p>} />
    </Card>
  );
}

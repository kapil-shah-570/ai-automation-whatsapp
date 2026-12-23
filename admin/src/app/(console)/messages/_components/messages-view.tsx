'use client';
import { useSearchParams } from 'next/navigation';
import { Download, X } from 'lucide-react';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, Input, Select, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { downloadFile } from '@/lib/api-client';
import { mainAppUrl } from '@/lib/main-app';
import { formatDateTime, formatNumber, toQuery } from '@/lib/utils';
import { useAdminOverview } from '@/features/admin/lib/hooks';
import type { MessageRecord } from '@/features/admin/lib/types';
import { CHANNEL_LABELS, KIND_LABELS } from '@/features/admin/lib/labels';

const FILTER_KEYS = ['from', 'to', 'userId', 'campaignId', 'channel', 'status', 'kind'] as const;

/** Every message record with filters and CSV export. */
export function MessagesView() {
  const sp = useSearchParams();
  const team = useAdminOverview().data?.team ?? [];
  const initial = Object.fromEntries(FILTER_KEYS.map((k) => [k, sp.get(k) ?? undefined]).filter(([, v]) => v));
  const list = usePagedList<MessageRecord>('admin-messages', '/admin/messages', initial, 50);
  const p = list.params;
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, p[k]]));
  const exporting = useMutationToast(() => downloadFile(`/admin/messages/export${toQuery(filters)}`, 'message-records.csv'));

  const columns: Column<MessageRecord>[] = [
    { key: 'at', header: 'Created', cell: (m) => <span className="whitespace-nowrap text-muted">{formatDateTime(m.createdAt)}</span> },
    { key: 'to', header: 'To', cell: (m) => m.customerId ? <a href={mainAppUrl(`/customers/${m.customerId._id}`)} target="_blank" rel="noreferrer" className="hover:underline"><p className="font-medium">{m.customerId.fullName}</p><p className="text-xs text-muted">{m.channel === 'email' ? m.customerId.email : m.customerId.phone}</p></a> : <span className="text-muted">Deleted contact</span> },
    {
      key: 'msg', header: 'Message',
      cell: (m) => (
        <div className="max-w-md">
          <p className="text-xs text-muted">{CHANNEL_LABELS[m.channel]} · {KIND_LABELS[m.kind] ?? m.kind}{m.campaignId?.name && <> · {m.campaignId.name}</>}</p>
          <p className="truncate">{m.subject ?? (m.template?.name ? `Template: ${m.template.name}` : m.body) ?? '—'}</p>
          {m.error?.message && <p className="truncate text-xs text-red-600">{m.error.message}</p>}
        </div>
      ),
    },
    { key: 'by', header: 'Sent by', cell: (m) => m.sentByName },
    { key: 'status', header: 'Status', cell: (m) => <div><StatusBadge status={m.status === 'read' && m.channel === 'email' ? 'opened' : m.status} /><p className="mt-0.5 text-xs text-muted whitespace-nowrap">{formatDateTime(m.readAt ?? m.deliveredAt ?? m.failedAt ?? m.sentAt) || ''}</p></div> },
  ];

  const active = FILTER_KEYS.filter((k) => p[k]);
  const campaignName = p.campaignId ? list.rows?.find((m) => m.campaignId?._id === p.campaignId)?.campaignId?.name : undefined;
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-default p-4">
        <Select aria-label="Person" className="w-52" value={String(p.userId ?? '')} onChange={(e) => list.set({ userId: e.target.value })}>
          <option value="">Everyone</option>
          <option value="automation">Automations & AI</option>
          {team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
        </Select>
        <Select aria-label="Channel" className="w-36" value={String(p.channel ?? '')} onChange={(e) => list.set({ channel: e.target.value })}>
          <option value="">Both channels</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option>
        </Select>
        <Select aria-label="Type" className="w-40" value={String(p.kind ?? '')} onChange={(e) => list.set({ kind: e.target.value })}>
          <option value="">Any type</option>
          {Object.entries(KIND_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        <Select aria-label="Status" className="w-40" value={String(p.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}>
          <option value="">Any status</option>
          <option value="queued">Waiting</option><option value="sent">Sent</option><option value="delivered">Delivered (incl. read)</option><option value="read">Read / opened</option>
          <option value="failed">Failed</option><option value="blocked">Blocked</option><option value="cancelled">Cancelled</option><option value="pending_approval">Awaiting approval</option>
        </Select>
        <Input aria-label="From" type="date" className="w-40" value={String(p.from ?? '')} onChange={(e) => list.set({ from: e.target.value })} />
        <Input aria-label="To" type="date" className="w-40" value={String(p.to ?? '')} onChange={(e) => list.set({ to: e.target.value })} />
        <Button variant="outline" className="ml-auto" loading={exporting.isPending} onClick={() => exporting.mutate(undefined)}><Download className="h-4 w-4" /> Export CSV</Button>
      </div>
      {(active.length > 0 || list.meta) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-default px-4 py-2 text-sm">
          {list.meta && <span className="font-medium">{formatNumber(list.meta.total)} messages</span>}
          {!!p.campaignId && <Badge tone="blue">Campaign: {campaignName ?? 'selected'}</Badge>}
          {active.length > 0 && <Button size="sm" variant="ghost" onClick={() => list.set(Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])))}><X className="h-3 w-3" /> Clear filters</Button>}
        </div>
      )}
      <DataTable columns={columns} rows={list.rows} rowKey={(m) => m._id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()}
        meta={list.meta} onPageChange={list.setPage} empty={<p className="p-6 text-center text-sm text-muted">No messages match these filters.</p>} />
    </Card>
  );
}

'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, Input, Select, StatusBadge } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime, formatNumber, titleCase } from '@/lib/utils';
import type { Campaign } from '@/types/api';
import { CAMPAIGN_STATUS_LIST } from './_lib/campaign-utils';
import { DeleteSendsDialog } from './_components/delete-sends-dialog';

export default function CampaignsPage() {
  const can = usePermission();
  const router = useRouter();
  const list = usePagedList<Campaign>('campaigns', '/campaigns');
  const [selected, setSelected] = useState<string[]>([]);
  // What to delete: the ticked sends, or every WhatsApp promotion.
  const [toDelete, setToDelete] = useState<'picked' | 'wa-promotions' | null>(null);
  const remove = useMutationToast(
    (withMessages: boolean) => api.post<{ deleted: number; messagesDeleted: number }>('/campaigns/bulk-delete', toDelete === 'picked' ? { ids: selected, withMessages } : { channel: 'whatsapp', purpose: 'marketing', withMessages }),
    {
      success: (d) => `Deleted ${formatNumber(d.deleted)} send(s)${d.messagesDeleted ? ` and ${formatNumber(d.messagesDeleted)} message(s)` : ''}`,
      invalidate: [['campaigns'], ['message-history']],
      onSuccess: () => { setToDelete(null); setSelected([]); },
    },
  );
  const canDelete = can('campaigns:write');
  const columns: Column<Campaign>[] = [
    { key: 'name', header: 'Campaign', cell: (c) => <div><p className="font-medium">{c.name}</p><p className="text-xs text-muted">{c.description}</p></div> },
    { key: 'channel', header: 'Channel', cell: (c) => <Badge tone={c.channel === 'whatsapp' ? 'green' : 'blue'}>{c.channel === 'whatsapp' ? 'WhatsApp' : 'Email'}</Badge> },
    { key: 'status', header: 'Status', cell: (c) => <span className="flex items-center gap-1"><StatusBadge status={c.status} />{c.status === 'scheduled' && c.deferredUntil && <span className="text-xs text-muted">quiet hours</span>}</span> },
    { key: 'audience', header: 'Audience', cell: (c) => <span className="text-sm">{formatNumber(c.audienceSize)}</span> },
    { key: 'sent', header: 'Sent / Delivered / Failed', cell: (c) => c.stats ? <span className="text-xs">{formatNumber(c.stats.sent)} / {formatNumber(c.stats.delivered)} / <span className={c.stats.failed ? 'text-red-600' : ''}>{formatNumber(c.stats.failed)}</span></span> : <span className="text-xs text-muted">—</span> },
    { key: 'when', header: 'Schedule', cell: (c) => <span className="text-xs text-muted">{c.completedAt ? `Done ${formatDateTime(c.completedAt)}` : c.scheduledAt ? formatDateTime(c.scheduledAt) : c.launchedAt ? `Started ${formatDateTime(c.launchedAt)}` : 'On approval'}</span> },
  ];
  return (
    <RequirePermission permission="campaigns:read">
      <PageHeader title="Campaigns" description="Bulk WhatsApp and email sends. They go out as soon as you send. Consent, weekly limits and quiet hours are respected." actions={can('campaigns:write') && <Link href="/campaigns/new"><Button><Plus className="h-4 w-4" /> New campaign</Button></Link>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-default p-4 max-sm:[&>select]:w-[calc(50%-0.375rem)]">
          <Input className="w-56" placeholder="Search campaigns…" aria-label="Search" onChange={(e) => list.set({ search: e.target.value })} />
          <Select className="w-44" aria-label="Status" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}><option value="">All statuses</option>{CAMPAIGN_STATUS_LIST.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>
          <Select className="w-36" aria-label="Channel" value={String(list.params.channel ?? '')} onChange={(e) => list.set({ channel: e.target.value })}><option value="">All channels</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option></Select>
          {canDelete && <div className="ml-auto flex flex-wrap gap-2">
            {selected.length > 0 && <Button variant="danger" onClick={() => setToDelete('picked')}><Trash2 className="h-4 w-4" /> Delete {selected.length} selected</Button>}
            <Button variant="outline" onClick={() => setToDelete('wa-promotions')}><Trash2 className="h-4 w-4" /> Delete all WhatsApp promotions</Button>
          </div>}
        </div>
        <DataTable columns={columns} rows={list.rows} rowKey={(c) => c._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={(c) => router.push(`/campaigns/${c._id}`)} empty="No campaigns yet."
          selectable={canDelete} selected={selected} onSelectedChange={setSelected} />
      </Card>
      <DeleteSendsDialog open={!!toDelete} onClose={() => setToDelete(null)} loading={remove.isPending} onConfirm={(w) => remove.mutate(w)}
        what={toDelete === 'picked' ? `${selected.length} send(s)` : 'every WhatsApp promotion'} />
    </RequirePermission>
  );
}

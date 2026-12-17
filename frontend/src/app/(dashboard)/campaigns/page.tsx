'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, Input, Select, StatusBadge } from '@/components/ui';
import { RequirePermission } from '@/components/layout/auth-guard';
import { usePagedList } from '@/hooks/use-paged-list';
import { usePermission } from '@/lib/permissions';
import { formatDateTime, formatNumber, titleCase } from '@/lib/utils';
import type { Campaign } from '@/types/api';
import { CAMPAIGN_STATUS_LIST } from './_lib/campaign-utils';

export default function CampaignsPage() {
  const can = usePermission();
  const router = useRouter();
  const list = usePagedList<Campaign>('campaigns', '/campaigns');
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
      <PageHeader title="Campaigns" description="Bulk WhatsApp and email sends. Consent, frequency limits, quiet hours and approvals are enforced." actions={can('campaigns:write') && <Link href="/campaigns/new"><Button><Plus className="h-4 w-4" /> New campaign</Button></Link>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-default p-4">
          <Input className="w-56" placeholder="Search campaigns…" aria-label="Search" onChange={(e) => list.set({ search: e.target.value })} />
          <Select className="w-44" aria-label="Status" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}><option value="">All statuses</option>{CAMPAIGN_STATUS_LIST.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>
          <Select className="w-36" aria-label="Channel" value={String(list.params.channel ?? '')} onChange={(e) => list.set({ channel: e.target.value })}><option value="">All channels</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option></Select>
        </div>
        <DataTable columns={columns} rows={list.rows} rowKey={(c) => c._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={(c) => router.push(`/campaigns/${c._id}`)} empty="No campaigns yet." />
      </Card>
    </RequirePermission>
  );
}

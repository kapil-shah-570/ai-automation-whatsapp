'use client';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Card, Select, StatusBadge } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, timeAgo, titleCase } from '@/lib/utils';
import type { Approval } from '@/types/api';
import { ApprovalDetail } from './approval-detail';
import { RESOURCE_LINK } from '../_lib/utils';

export function ApprovalsView() {
  const sp = useSearchParams();
  const list = usePagedList<Approval>('approvals', '/approvals', { status: 'pending' });
  const [openId, setOpenId] = useState<string | null>(sp.get('id'));
  const columns: Column<Approval>[] = [
    { key: 'title', header: 'Request', cell: (a) => <div><p className="font-medium">{a.title}</p><p className="text-xs text-muted">{a.summary}</p></div> },
    { key: 'type', header: 'Type', cell: (a) => <Badge tone="purple">{titleCase(a.type)}</Badge> },
    { key: 'requestedBy', header: 'Requested by', cell: (a) => <span className="text-sm">{a.requestedBy?.fullName ?? 'System'}</span> },
    { key: 'createdAt', header: 'Requested', cell: (a) => <span className="text-xs text-muted" title={formatDateTime(a.createdAt)}>{timeAgo(a.createdAt)}</span> },
    { key: 'status', header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
  ];
  return (
    <RequirePermission permission="approvals:read">
      <PageHeader title="Approvals" description="Bulk messages, public AI content and social posts wait here for review before anything is sent or published." />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-default p-4 max-sm:[&>select]:w-[calc(50%-0.375rem)]">
          <Select className="w-44" aria-label="Status" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}>
            <option value="">All</option>{['pending', 'approved', 'rejected', 'changes_requested', 'cancelled'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
          </Select>
          <Select className="w-44" aria-label="Type" value={String(list.params.type ?? '')} onChange={(e) => list.set({ type: e.target.value })}>
            <option value="">All types</option>{Object.keys(RESOURCE_LINK).map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
          </Select>
        </div>
        <DataTable columns={columns} rows={list.rows} rowKey={(a) => a._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={(a) => setOpenId(a._id)} empty="Nothing waiting for approval." />
      </Card>
      {openId && <ApprovalDetail id={openId} onClose={() => setOpenId(null)} />}
    </RequirePermission>
  );
}

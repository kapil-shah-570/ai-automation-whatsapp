'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, ConfirmDialog } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDate, formatNumber } from '@/lib/utils';
import type { Segment } from '@/types/api';
import { SegmentEditor } from './_components/segment-editor';

export default function SegmentsPage() {
  const can = usePermission();
  const list = usePagedList<Segment>('segments', '/segments');
  const [editing, setEditing] = useState<Segment | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Segment | null>(null);
  const del = useMutationToast((id: string) => api.delete(`/segments/${id}`), { success: 'Segment deleted', invalidate: [['segments']], onSuccess: () => setDeleting(null) });
  const columns: Column<Segment>[] = [
    { key: 'name', header: 'Segment', cell: (s) => <div><p className="font-medium">{s.name}</p><p className="text-xs text-muted">{s.description}</p></div> },
    { key: 'rules', header: 'Rules', cell: (s) => <span className="text-xs text-muted">{s.rules.conditions.length} condition(s), match {s.rules.match}</span> },
    { key: 'count', header: 'Customers', cell: (s) => <Badge tone="blue">{formatNumber(s.cachedCount)}</Badge> },
    { key: 'updatedAt', header: 'Updated', cell: (s) => <span className="text-xs text-muted">{formatDate(s.updatedAt)}</span> },
    { key: 'actions', header: '', cell: (s) => <div className="flex justify-end gap-1">
      <Link href={`/customers?segmentId=${s._id}`} onClick={(e) => e.stopPropagation()}><Button size="sm" variant="ghost"><Users className="h-4 w-4" /> View</Button></Link>
      {can('segments:manage') && <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setDeleting(s); }}>Delete</Button>}
    </div> },
  ];
  return (
    <RequirePermission permission="customers:read">
      <PageHeader title="Segments" description="Dynamic audiences that update as customer data changes." actions={can('segments:manage') && <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> New segment</Button>} />
      <Card><DataTable columns={columns} rows={list.rows} rowKey={(s) => s._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={can('segments:manage') ? setEditing : undefined} /></Card>
      {editing && <SegmentEditor segment={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && del.mutate(deleting._id)} danger title="Delete segment?" message="Customers are not affected. Campaigns or workflows using this segment will need a new audience." loading={del.isPending} />
    </RequirePermission>
  );
}

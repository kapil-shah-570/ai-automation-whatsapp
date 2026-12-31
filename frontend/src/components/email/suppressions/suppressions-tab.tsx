'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, Field, Input, Modal, Select } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime, titleCase } from '@/lib/utils';
import type { Suppression } from '@/types/api';

export function SuppressionsTab() {
  const can = usePermission();
  const list = usePagedList<Suppression>('suppressions', '/suppressions');
  const [adding, setAdding] = useState(false);
  const [v, setV] = useState({ channel: 'email', value: '', note: '' });
  const add = useMutationToast(() => api.post('/suppressions', v), { success: 'Added to suppression list', invalidate: [['suppressions']], onSuccess: () => { setAdding(false); setV({ channel: 'email', value: '', note: '' }); } });
  const remove = useMutationToast((id: string) => api.delete(`/suppressions/${id}`), { success: 'Removed', invalidate: [['suppressions']] });
  const columns: Column<Suppression>[] = [
    { key: 'value', header: 'Address / number', cell: (s) => <span className="font-mono text-xs">{s.value}</span> },
    { key: 'channel', header: 'Channel', cell: (s) => <Badge>{s.channel}</Badge> },
    { key: 'reason', header: 'Reason', cell: (s) => <Badge tone={s.reason === 'manual' ? 'gray' : 'red'}>{titleCase(s.reason)}</Badge> },
    { key: 'note', header: 'Note', cell: (s) => <span className="text-xs text-muted">{s.note}</span> },
    { key: 'createdAt', header: 'Added', cell: (s) => <span className="text-xs text-muted">{formatDateTime(s.createdAt)}</span> },
    { key: 'a', header: '', cell: (s) => can('campaigns:write') && <Button size="sm" variant="ghost" onClick={() => remove.mutate(s._id)}>Remove</Button> },
  ];
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-2">
        <p className="text-sm text-muted">Addresses here are never messaged, whatever their consent or segment.</p>
        {can('campaigns:write') && <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add</Button>}
      </div>
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-default p-4">
          <Input className="w-56" placeholder="Search…" onChange={(e) => list.set({ search: e.target.value })} aria-label="Search" />
          <Select className="w-36" aria-label="Channel" value={String(list.params.channel ?? '')} onChange={(e) => list.set({ channel: e.target.value })}><option value="">All channels</option><option value="email">Email</option><option value="whatsapp">WhatsApp</option></Select>
        </div>
        <DataTable columns={columns} rows={list.rows} rowKey={(s) => s._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} empty="The suppression list is empty." />
      </Card>
      <Modal open={adding} onClose={() => setAdding(false)} title="Add to suppression list" footer={<><Button variant="outline" onClick={() => setAdding(false)}>Cancel</Button><Button onClick={() => add.mutate(undefined)} loading={add.isPending} disabled={v.value.trim().length < 3}>Add</Button></>}>
        <div className="space-y-4">
          <Field label="Channel"><Select value={v.channel} onChange={(e) => setV({ ...v, channel: e.target.value })}><option value="email">Email</option><option value="whatsapp">WhatsApp</option></Select></Field>
          <Field label={v.channel === 'email' ? 'Email address' : 'Phone number (E.164)'}><Input value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} /></Field>
          <Field label="Note"><Input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
        </div>
      </Modal>
    </>
  );
}

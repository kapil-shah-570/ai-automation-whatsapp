'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, Input, Select, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { cn, formatDateTime } from '@/lib/utils';
import { mainAppUrl } from '@/lib/main-app';
import type { Task } from '@/types/api';
import type { TeamMember } from '../lib/types';

const INVALIDATE = [['admin-tasks'], ['admin-overview'], ['tasks']];

/** Every task in the company: filter by person / status / due date, assign new work, and act on many at once. */
export const TasksPanel = ({ team, initialAssignee, initialDue }: { team: TeamMember[]; initialAssignee?: string; initialDue?: string }) => {
  const list = usePagedList<Task>('admin-tasks', '/tasks', { status: 'open', ...(initialAssignee ? { assignedTo: initialAssignee } : {}), ...(initialDue ? { due: initialDue } : {}) }, 25);
  const [selected, setSelected] = useState<string[]>([]);
  const [reassignTo, setReassignTo] = useState('');
  const [draft, setDraft] = useState({ title: '', assignedTo: '', dueAt: '' });
  const active = team.filter((u) => u.status === 'active');

  const bulk = useMutationToast((v: { action: string; assignedTo?: string | null }) => api.post<{ modified: number }>('/admin/tasks/bulk', { ids: selected, ...v }), {
    success: (r) => `${r.modified} task(s) updated`, invalidate: INVALIDATE, onSuccess: () => setSelected([]),
  });
  const create = useMutationToast(() => api.post('/tasks', { title: draft.title, assignedTo: draft.assignedTo || undefined, dueAt: draft.dueAt ? new Date(draft.dueAt).toISOString() : undefined }), {
    success: 'Task assigned', invalidate: INVALIDATE, onSuccess: () => setDraft({ title: '', assignedTo: '', dueAt: '' }),
  });

  const columns: Column<Task>[] = [
    { key: 'title', header: 'Task', cell: (t) => <div><p className="font-medium">{t.title}</p>{t.customerId && <a href={mainAppUrl(`/customers/${t.customerId._id}`)} target="_blank" rel="noreferrer" className="text-xs text-brand-600 hover:underline">{t.customerId.fullName}</a>}</div> },
    { key: 'assignedTo', header: 'Assigned to', cell: (t) => t.assignedTo?.fullName ?? <Badge tone="yellow">Unassigned</Badge> },
    {
      key: 'dueAt', header: 'Due',
      cell: (t) => {
        const overdue = t.status === 'open' && t.dueAt && new Date(t.dueAt) < new Date();
        return <span className={cn('whitespace-nowrap', overdue ? 'font-medium text-red-600' : 'text-muted')}>{t.dueAt ? formatDateTime(t.dueAt) : '—'}{overdue && ' · overdue'}</span>;
      },
    },
    { key: 'status', header: 'Status', cell: (t) => <StatusBadge status={t.status} /> },
  ];

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (draft.title.trim()) create.mutate(undefined); }}>
          <Input aria-label="New task" placeholder="New task, e.g. Call back Ram about the order" className="min-w-64 flex-1" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <Select aria-label="Assign to" className="w-48" value={draft.assignedTo} onChange={(e) => setDraft({ ...draft, assignedTo: e.target.value })}>
            <option value="">Unassigned</option>
            {active.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </Select>
          <Input aria-label="Due" type="datetime-local" className="w-56" value={draft.dueAt} onChange={(e) => setDraft({ ...draft, dueAt: e.target.value })} />
          <Button type="submit" disabled={!draft.title.trim()} loading={create.isPending}><Plus className="h-4 w-4" /> Assign task</Button>
        </form>
      </Card>

      <Card>
        <div className="flex flex-wrap gap-3 border-b border-default p-4">
          <Select aria-label="Person" className="w-52" value={String(list.params.assignedTo ?? '')} onChange={(e) => list.set({ assignedTo: e.target.value })}>
            <option value="">Everyone</option>
            <option value="none">Unassigned</option>
            {team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </Select>
          <Select aria-label="Status" className="w-40" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}>
            <option value="">Any status</option><option value="open">Open</option><option value="done">Done</option><option value="cancelled">Cancelled</option>
          </Select>
          <Select aria-label="Due" className="w-40" value={String(list.params.due ?? '')} onChange={(e) => list.set({ due: e.target.value })}>
            <option value="">Any due date</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="upcoming">Upcoming</option>
          </Select>
        </div>
        {selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-default bg-surface-2 px-4 py-2 text-sm">
            <span className="font-medium">{selected.length} selected</span>
            <Select aria-label="Reassign to" className="w-48" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
              <option value="">Reassign to…</option>
              <option value="none">Nobody (unassign)</option>
              {active.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
            </Select>
            <Button size="sm" variant="outline" disabled={!reassignTo} onClick={() => bulk.mutate({ action: 'reassign', assignedTo: reassignTo === 'none' ? null : reassignTo })}>Reassign</Button>
            <Button size="sm" variant="outline" onClick={() => bulk.mutate({ action: 'complete' })}>Mark done</Button>
            <Button size="sm" variant="outline" onClick={() => bulk.mutate({ action: 'reopen' })}>Reopen</Button>
            <Button size="sm" variant="ghost" onClick={() => bulk.mutate({ action: 'cancel' })}>Cancel tasks</Button>
          </div>
        )}
        <DataTable columns={columns} rows={list.rows} rowKey={(t) => t._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage}
          selectable selected={selected} onSelectedChange={setSelected} />
      </Card>
    </div>
  );
};

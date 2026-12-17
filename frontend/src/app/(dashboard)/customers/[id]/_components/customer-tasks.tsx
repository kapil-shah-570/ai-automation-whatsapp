'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Plus } from 'lucide-react';
import { Button, Card, CardHeader, Input, Checkbox } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { cn, formatDateTime } from '@/lib/utils';
import type { Task } from '@/types/api';

export const CustomerTasks = ({ customerId }: { customerId: string }) => {
  const can = usePermission();
  const q = useQuery({ queryKey: ['tasks', customerId], queryFn: () => api.get<Task[]>(`/tasks?customerId=${customerId}&limit=50`) });
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState('');
  const inv = [['tasks', customerId], ['timeline', customerId]];
  const create = useMutationToast((v: object) => api.post('/tasks', v), { success: 'Follow-up scheduled', invalidate: inv, onSuccess: () => { setTitle(''); setDueAt(''); } });
  const toggle = useMutationToast((t: Task) => api.patch(`/tasks/${t._id}`, { status: t.status === 'done' ? 'open' : 'done' }), { invalidate: inv });
  return (
    <Card>
      <CardHeader title="Follow-ups & tasks" />
      <ul className="divide-y divide-[var(--border)]">
        {q.data?.map((t) => {
          const overdue = t.status === 'open' && t.dueAt && new Date(t.dueAt) < new Date();
          return (
            <li key={t._id} className="flex items-start gap-3 px-5 py-3 text-sm">
              <Checkbox checked={t.status === 'done'} disabled={!can('tasks:manage')} onChange={() => toggle.mutate(t)} aria-label={`Mark ${t.title} done`} />
              <div>
                <p className={cn(t.status === 'done' && 'text-muted line-through')}>{t.title}</p>
                {t.dueAt && <p className={cn('flex items-center gap-1 text-xs', overdue ? 'text-red-600' : 'text-muted')}><CalendarClock className="h-3 w-3" />{formatDateTime(t.dueAt)}{overdue && ' · overdue'}</p>}
              </div>
            </li>
          );
        })}
        {!q.data?.length && <li className="px-5 py-4 text-sm text-muted">No tasks.</li>}
      </ul>
      {can('tasks:manage') && (
        <form className="flex flex-wrap gap-2 border-t border-default p-4" onSubmit={(e) => { e.preventDefault(); if (title.trim()) create.mutate({ customerId, title, type: 'follow_up', dueAt: dueAt ? new Date(dueAt).toISOString() : undefined }); }}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Follow-up title" aria-label="Task title" className="min-w-0 flex-1" />
          <Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} aria-label="Due date" className="w-auto" />
          <Button type="submit" size="icon" aria-label="Add task" loading={create.isPending}><Plus className="h-4 w-4" /></Button>
        </form>
      )}
    </Card>
  );
};

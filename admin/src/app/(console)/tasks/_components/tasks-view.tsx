'use client';
import { useSearchParams } from 'next/navigation';
import { useAdminOverview } from '@/features/admin/lib/hooks';
import { TasksPanel } from '@/features/admin/components/tasks-panel';

/** Tasks of the whole company, filtered from the link (?assignedTo, ?due). */
export function TasksView() {
  const sp = useSearchParams();
  const q = useAdminOverview();
  const assignedTo = sp.get('assignedTo') ?? undefined;
  const due = sp.get('due') ?? undefined;
  return <TasksPanel key={`${assignedTo}-${due}`} team={q.data?.team ?? []} initialAssignee={assignedTo} initialDue={due} />;
}

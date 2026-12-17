'use client';
import { useQuery } from '@tanstack/react-query';
import { Undo2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, PageLoader } from '@/components/ui';
import { STEP_LABELS, TRIGGER_LABELS } from '@/components/automation/workflow-meta';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatDateTime } from '@/lib/utils';
import type { WorkflowVersion } from '@/types/api';

export const Versions = ({ workflowId, canManage, onRestored }: { workflowId: string; canManage: boolean; onRestored: () => void }) => {
  const q = useQuery({ queryKey: ['workflow-versions', workflowId], queryFn: () => api.get<WorkflowVersion[]>(`/automation/workflows/${workflowId}/versions`) });
  const restore = useMutationToast((v: number) => api.post(`/automation/workflows/${workflowId}/versions/${v}/restore`), { success: 'Version copied into the draft — publish to make it live', invalidate: [['workflow', workflowId]], onSuccess: onRestored });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!q.data?.length) return <Card><EmptyState title="Not published yet" description="Each publish creates a version you can return to." /></Card>;
  return (
    <Card>
      <ul className="divide-y divide-default">
        {q.data.map((v) => (
          <li key={v.version} className="flex flex-wrap items-center gap-3 p-4">
            <Badge tone={v.current ? 'green' : 'gray'}>v{v.version}{v.current ? ' · live' : ''}</Badge>
            <div className="min-w-0 flex-1">
              <p className="text-sm">{TRIGGER_LABELS[v.definition.trigger.type]} → {v.definition.steps.map((s) => s.name ?? STEP_LABELS[s.type]).join(' → ')}</p>
              <p className="text-xs text-muted">{formatDateTime(v.publishedAt)}{v.note ? ` · ${v.note}` : ''}</p>
            </div>
            {canManage && <Button variant="outline" size="sm" onClick={() => restore.mutate(v.version)} loading={restore.isPending}><Undo2 className="h-4 w-4" /> Restore to draft</Button>}
          </li>
        ))}
      </ul>
    </Card>
  );
};

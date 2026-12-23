'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Ban, RotateCcw } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { RequirePermission } from '@/components/layout/require-permission';
import { Button, Card, CardBody, CardHeader, ErrorState, PageLoader } from '@/components/ui';
import { RunStatusBadge } from '../../_components/run-status-badge';
import { StepStatusBadge } from '../../_components/step-status-badge';
import { STEP_LABELS, TRIGGER_LABELS } from '@/components/automation/workflow-meta';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime, titleCase } from '@/lib/utils';
import type { WorkflowRun } from '@/types/api';
import { JsonBlock } from './_components/json-block';

const ACTIVE = ['running', 'waiting', 'waiting_approval'];

const duration = (a: string, b?: string) => {
  if (!b) return '';
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return ms < 1000 ? `${ms} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60_000)} min`;
};

export default function RunPage() {
  const { id } = useParams<{ id: string }>();
  const can = usePermission();
  const q = useQuery({
    queryKey: ['workflow-run', id], queryFn: () => api.get<WorkflowRun>(`/automation/runs/${id}`),
    refetchInterval: (query) => (query.state.data && ACTIVE.includes(query.state.data.status) ? 3000 : false),
  });
  const inv = [['workflow-run', id], ['automation-runs'], ['workflow-runs']];
  const cancel = useMutationToast(() => api.post(`/automation/runs/${id}/cancel`), { success: 'Run cancelled', invalidate: inv });
  const retry = useMutationToast(() => api.post(`/automation/runs/${id}/retry`), { success: 'Retrying from the failed step', invalidate: inv });
  if (q.isLoading) return <PageLoader />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data;
  const stepName = (stepId?: string) => { const s = r.definition?.steps.find((x) => x.id === stepId); return s ? s.name ?? STEP_LABELS[s.type] ?? s.id : stepId; };
  return (
    <RequirePermission permission="automation:read">
      <PageHeader
        title={`Run of ${r.workflowName}`}
        description={<span className="flex flex-wrap items-center gap-2"><RunStatusBadge status={r.status} /><span className="text-xs text-muted">v{r.version} · started {formatDateTime(r.startedAt)}{r.finishedAt ? ` · finished ${formatDateTime(r.finishedAt)}` : ''}{r.retries ? ` · retried ${r.retries}×` : ''}</span><Link className="text-xs text-brand-600 hover:underline" href={`/automation/${r.workflowId}`}>Open workflow</Link></span>}
        actions={can('automation:manage') && (
          <div className="flex gap-2">
            {ACTIVE.includes(r.status) && <Button variant="danger" onClick={() => cancel.mutate(undefined)} loading={cancel.isPending}><Ban className="h-4 w-4" /> Cancel run</Button>}
            {r.status === 'failed' && <Button onClick={() => retry.mutate(undefined)} loading={retry.isPending}><RotateCcw className="h-4 w-4" /> Retry from failed step</Button>}
          </div>
        )}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {r.error && <Card className="border-red-300 dark:border-red-800"><CardBody className="text-sm text-red-700 dark:text-red-400"><p className="font-medium">Failed at “{stepName(r.failedStepId ?? r.currentStepId)}”</p><p className="mt-1">{r.error}</p>{r.status === 'failed' && <p className="mt-2 text-xs text-muted">Retrying is safe: messages and webhook calls are de-duplicated per run and step.</p>}</CardBody></Card>}
          {r.status === 'waiting' && r.resumeAt && <Card><CardBody className="text-sm">Waiting until <strong>{formatDateTime(r.resumeAt)}</strong> at “{stepName(r.currentStepId)}”.</CardBody></Card>}
          {r.status === 'waiting_approval' && <Card><CardBody className="text-sm">Waiting for approval at “{stepName(r.currentStepId)}”. <Link href={`/approvals?id=${r.approvalId}`} className="text-brand-600 hover:underline">Open approval</Link></CardBody></Card>}
          <Card>
            <CardHeader title="Step log" description="Every attempt of every step, in order." />
            {r.steps?.length ? (
              <ol className="divide-y divide-default">
                {r.steps.map((s, i) => (
                  <li key={i} className="space-y-2 p-4">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{s.name ?? STEP_LABELS[s.type] ?? s.type}</span>
                      <StepStatusBadge status={s.status} />
                      {s.attempt > 1 && <span className="text-xs text-muted">attempt {s.attempt}</span>}
                      <span className="ml-auto text-xs text-muted">{formatDateTime(s.startedAt)} {duration(s.startedAt, s.finishedAt) && `· ${duration(s.startedAt, s.finishedAt)}`}</span>
                    </div>
                    {s.error && <p className={`text-sm ${s.status === 'failed' ? 'text-red-600' : 'text-muted'}`}>{s.error}</p>}
                    {s.output !== undefined && s.output !== null && <details><summary className="cursor-pointer text-xs text-muted">Output</summary><JsonBlock value={s.output} /></details>}
                  </li>
                ))}
              </ol>
            ) : <CardBody className="text-sm text-muted">No steps executed yet.</CardBody>}
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Trigger" />
            <CardBody className="space-y-2 text-sm">
              <p>{TRIGGER_LABELS[r.trigger.type] ?? titleCase(r.trigger.type)}</p>
              {r.customerId && <p>Customer: <Link className="text-brand-600 hover:underline" href={`/customers/${r.customerId._id}`}>{r.customerId.fullName}</Link></p>}
              {r.parentRunId && <p>Started by <Link className="text-brand-600 hover:underline" href={`/automation/runs/${r.parentRunId}`}>another run</Link></p>}
              {r.cancelledBy && <p>Cancelled by {r.cancelledBy.fullName}</p>}
              <details><summary className="cursor-pointer text-xs text-muted">Payload</summary><JsonBlock value={r.trigger.payload} /></details>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Variables" description="Outputs saved by steps ({{vars.*}})." />
            <CardBody>{r.vars && Object.keys(r.vars).length ? <JsonBlock value={r.vars} /> : <p className="text-sm text-muted">None.</p>}</CardBody>
          </Card>
        </div>
      </div>
    </RequirePermission>
  );
}

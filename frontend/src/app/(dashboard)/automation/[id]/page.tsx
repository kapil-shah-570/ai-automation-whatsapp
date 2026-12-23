'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Plus, Save } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { RequirePermission } from '@/components/layout/require-permission';
import { Badge, Button, Card, CardBody, ConfirmDialog, EmptyState, ErrorState, PageLoader, StatusBadge, Tabs } from '@/components/ui';
import { StepCard } from './_components/step-card';
import { PLACEHOLDER_HINT, defaultStep, nextStepId } from '@/components/automation/workflow-meta';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime } from '@/lib/utils';
import type { WfDefinition, WfStep, Workflow } from '@/types/api';
import { RunNowModal } from './_components/run-now-modal';
import { Versions } from './_components/versions';
import { WorkflowRuns } from './_components/workflow-runs';
import { WorkflowActions } from './_components/workflow-actions';
import { TriggerCard } from './_components/trigger-card';
import { ConditionsCard } from './_components/conditions-card';
import { WorkflowSettingsCard } from './_components/workflow-settings-card';
import { AddStepModal } from './_components/add-step-modal';
import { PublishModal } from './_components/publish-modal';
import { emptyConds } from './_lib/empty-conditions';
import { groupIssues } from './_lib/group-issues';

/** Workflow builder: trigger, conditions, steps, runs, versions and settings of one workflow. */
export default function WorkflowBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const can = usePermission();
  const canManage = can('automation:manage');
  const q = useQuery({ queryKey: ['workflow', id], queryFn: () => api.get<Workflow>(`/automation/workflows/${id}`) });
  const [edit, setEdit] = useState<{ def: WfDefinition; meta: { name: string; description: string; allowReentry: boolean; reentryCooldownHours: number } } | null>(null);
  const [tab, setTab] = useState('builder');
  const [adding, setAdding] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | 'archive' | 'delete'>(null);
  const [note, setNote] = useState('');

  const wf = q.data;
  const dirty = edit !== null;
  const def: WfDefinition | null = edit?.def ?? (wf ? { ...wf.draft, conditions: wf.draft.conditions ?? emptyConds, steps: wf.draft.steps ?? [] } : null);
  const meta = edit?.meta ?? (wf ? { name: wf.name, description: wf.description ?? '', allowReentry: wf.settings.allowReentry, reentryCooldownHours: wf.settings.reentryCooldownHours } : null);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const update = (d: WfDefinition) => setEdit({ def: d, meta: meta! });
  const updateMeta = (m: Partial<NonNullable<typeof meta>>) => setEdit({ def: def!, meta: { ...meta!, ...m } });
  const readOnly = !canManage || wf?.status === 'archived';
  const invalidate = [['workflow', id], ['workflows']];

  const save = useMutationToast(() => api.patch<Workflow>(`/automation/workflows/${id}`, {
    name: meta!.name, description: meta!.description, definition: def, settings: { allowReentry: meta!.allowReentry, reentryCooldownHours: meta!.reentryCooldownHours },
  }), { success: 'Draft saved', invalidate, onSuccess: () => setEdit(null) });
  const publish = useMutationToast(async () => {
    if (dirty) await save.mutateAsync(undefined);
    return api.post<Workflow>(`/automation/workflows/${id}/publish`, { note: note || undefined });
  }, { success: (w) => `Published version ${w.publishedVersion}`, invalidate: [...invalidate, ['workflow-versions', id]], onSuccess: () => { setPublishOpen(false); setNote(''); } });
  const action = useMutationToast((a: 'activate' | 'pause' | 'archive' | 'restore') => api.post<Workflow & { cancelledRuns?: number }>(`/automation/workflows/${id}/${a}`), {
    success: (w) => (w.status === 'archived' ? `Archived${w.cancelledRuns ? ` — ${w.cancelledRuns} run(s) cancelled` : ''}` : `Workflow ${w.status}`), invalidate, onSuccess: () => setConfirm(null),
  });
  const duplicate = useMutationToast(() => api.post<Workflow>(`/automation/workflows/${id}/duplicate`), { success: 'Duplicated', onSuccess: (w) => router.push(`/automation/${w._id}`) });
  const remove = useMutationToast(() => api.delete(`/automation/workflows/${id}`), { success: 'Workflow deleted', invalidate: [['workflows']], onSuccess: () => router.push('/automation') });

  const issues = useMemo(() => groupIssues(dirty ? [] : wf?.issues ?? [], edit?.def.steps ?? wf?.draft.steps ?? []), [wf, edit, dirty]);

  if (q.isLoading) return <PageLoader />;
  if (q.error || !wf || !def || !meta) return <ErrorState error={q.error} onRetry={q.refetch} />;

  const steps = def.steps;
  const setStep = (i: number, s: WfStep) => {
    const old = steps[i]!.id;
    let list = steps.map((x, j) => (j === i ? s : x));
    if (old !== s.id) list = list.map((x) => ({ ...x, next: x.next === old ? s.id : x.next, onTrue: x.onTrue === old ? s.id : x.onTrue, onFalse: x.onFalse === old ? s.id : x.onFalse, onRejected: x.onRejected === old ? s.id : x.onRejected }));
    update({ ...def, steps: list });
  };
  const move = (i: number, dir: -1 | 1) => { const list = [...steps]; const [s] = list.splice(i, 1); list.splice(i + dir, 0, s!); update({ ...def, steps: list }); };
  const removeStep = (i: number) => {
    const gone = steps[i]!.id;
    const clean = (v: string | null | undefined) => (v === gone ? undefined : v);
    update({ ...def, steps: steps.filter((_, j) => j !== i).map((x) => ({ ...x, next: clean(x.next), onTrue: clean(x.onTrue), onFalse: clean(x.onFalse), onRejected: clean(x.onRejected) })) });
  };
  const addStep = (type: string) => { update({ ...def, steps: [...steps, defaultStep(type, nextStepId(steps, type))] }); setAdding(false); };

  return (
    <RequirePermission permission="automation:read">
      <PageHeader
        title={meta.name || 'Workflow'}
        description={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={wf.status} />{wf.publishedVersion ? <Badge tone="blue">v{wf.publishedVersion} live</Badge> : <Badge>never published</Badge>}{(dirty || wf.hasUnpublishedChanges) && wf.publishedVersion > 0 && <Badge tone="yellow">unpublished changes</Badge>}{wf.nextRunAt && <span className="text-xs text-muted">Next run {formatDateTime(wf.nextRunAt)}</span>}<Link href="/automation" className="text-xs text-brand-600 hover:underline">← All workflows</Link></span>}
        actions={canManage && (
          <WorkflowActions wf={wf} dirty={dirty} saving={save.isPending} acting={action.isPending} onSave={() => save.mutate(undefined)} onPublish={() => setPublishOpen(true)}
            onAction={(a) => action.mutate(a)} onRunNow={() => setRunOpen(true)} onDuplicate={() => duplicate.mutate(undefined)} onConfirm={setConfirm} />
        )}
      />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ key: 'builder', label: 'Builder' }, { key: 'runs', label: 'Runs', count: wf.stats.runs }, { key: 'versions', label: 'Versions', count: wf.versionCount }, { key: 'settings', label: 'Settings' }]} />

      {tab === 'builder' && (
        <div className="space-y-4">
          {issues.general.length > 0 && (
            <Card className="border-amber-300 dark:border-amber-800"><CardBody className="flex gap-3 text-sm"><AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" /><div><p className="font-medium">Fix these before publishing</p><ul className="mt-1 list-disc pl-5">{issues.general.map((i) => <li key={i}>{i}</li>)}</ul></div></CardBody></Card>
          )}
          <TriggerCard def={def} update={update} readOnly={readOnly} wf={wf} canManage={canManage} />
          <ConditionsCard def={def} update={update} readOnly={readOnly} />
          <div className="flex items-center justify-between">
            <div><h2 className="font-semibold">3. Steps</h2><p className="text-xs text-muted">{PLACEHOLDER_HINT}</p></div>
            {!readOnly && <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add step</Button>}
          </div>
          {steps.length === 0 && <Card><EmptyState title="No steps yet" description="Add the actions this workflow should perform." action={!readOnly && <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add step</Button>} /></Card>}
          {steps.map((s, i) => (
            <StepCard key={`${i}-${s.type}`} step={s} index={i} steps={steps} readOnly={readOnly} issues={issues.byStep[s.id] ?? []}
              onChange={(x) => setStep(i, x)} onRemove={() => removeStep(i)} onMove={(d) => move(i, d)} />
          ))}
          {dirty && canManage && <div className="sticky bottom-4 flex justify-end"><Button onClick={() => save.mutate(undefined)} loading={save.isPending}><Save className="h-4 w-4" /> Save draft</Button></div>}
        </div>
      )}

      {tab === 'runs' && <WorkflowRuns workflowId={id} />}
      {tab === 'versions' && <Versions workflowId={id} canManage={canManage && wf.status !== 'archived'} onRestored={() => { setEdit(null); setTab('builder'); }} />}
      {tab === 'settings' && (
        <WorkflowSettingsCard meta={meta} updateMeta={updateMeta} readOnly={readOnly} canManage={canManage} dirty={dirty} saving={save.isPending} onSave={() => save.mutate(undefined)} />
      )}

      <AddStepModal open={adding} onClose={() => setAdding(false)} onPick={addStep} />
      <PublishModal open={publishOpen} onClose={() => setPublishOpen(false)} note={note} setNote={setNote} publishing={publish.isPending} onPublish={() => publish.mutate(undefined)} active={wf.status === 'active'} />
      {runOpen && <RunNowModal workflowId={id} onClose={() => setRunOpen(false)} />}
      <ConfirmDialog open={confirm === 'archive'} onClose={() => setConfirm(null)} onConfirm={() => action.mutate('archive')} loading={action.isPending} danger title="Archive workflow?" message="Triggers stop and every run in progress is cancelled. You can restore it later." confirmLabel="Archive" />
      <ConfirmDialog open={confirm === 'delete'} onClose={() => setConfirm(null)} onConfirm={() => remove.mutate(undefined)} loading={remove.isPending} danger title="Delete workflow?" message="This permanently deletes the workflow and its execution history." confirmLabel="Delete" />
    </RequirePermission>
  );
}

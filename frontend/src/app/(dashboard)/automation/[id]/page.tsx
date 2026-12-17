'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Archive, Copy, Pause, Play, Plus, Rocket, Save, Trash2, Undo2, Zap } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { RequirePermission } from '@/components/layout/auth-guard';
import { Badge, Button, Card, CardBody, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, PageLoader, Select, StatusBadge, Switch, Tabs, Textarea } from '@/components/ui';
import { RuleBuilder } from '@/components/shared/rule-builder';
import { ConfigFields } from './_components/config-fields';
import { StepCard } from './_components/step-card';
import { CONTEXT_FIELDS, STEP_GROUPS, STEP_LABELS, TRIGGER_FIELDS, TRIGGER_LABELS, PLACEHOLDER_HINT, defaultStep, defaultTriggerConfig, nextStepId } from '@/components/automation/workflow-meta';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime } from '@/lib/utils';
import type { WfConditions, WfDefinition, WfStep, Workflow } from '@/types/api';
import { HookPanel } from './_components/hook-panel';
import { RunNowModal } from './_components/run-now-modal';
import { Versions } from './_components/versions';
import { WorkflowRuns } from './_components/workflow-runs';

const emptyConds: WfConditions = { match: 'all', conditions: [] };

/** Splits server issues into per-step and general messages. */
const groupIssues = (issues: string[], steps: WfStep[]) => {
  const byStep: Record<string, string[]> = {};
  const general: string[] = [];
  for (const i of issues) {
    const named = i.match(/Step "([^"]+)"/)?.[1];
    const idx = i.match(/^steps\.(\d+)\./)?.[1];
    const id = named ?? (idx !== undefined ? steps[Number(idx)]?.id : undefined);
    if (id) (byStep[id] ??= []).push(i.replace(/^steps\.\d+\./, '')); else general.push(i);
  }
  return { byStep, general };
};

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
          <div className="flex flex-wrap gap-2">
            {wf.status !== 'archived' && <Button variant="outline" onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!dirty}><Save className="h-4 w-4" /> Save draft</Button>}
            {wf.status !== 'archived' && <Button onClick={() => setPublishOpen(true)}><Rocket className="h-4 w-4" /> Publish</Button>}
            {wf.publishedVersion > 0 && wf.status !== 'active' && wf.status !== 'archived' && <Button variant="outline" onClick={() => action.mutate('activate')} loading={action.isPending}><Play className="h-4 w-4" /> Activate</Button>}
            {wf.status === 'active' && <Button variant="outline" onClick={() => action.mutate('pause')} loading={action.isPending}><Pause className="h-4 w-4" /> Pause</Button>}
            {wf.publishedVersion > 0 && wf.status !== 'archived' && <Button variant="outline" onClick={() => setRunOpen(true)}><Zap className="h-4 w-4" /> Run now</Button>}
            <Button variant="ghost" onClick={() => duplicate.mutate(undefined)} aria-label="Duplicate"><Copy className="h-4 w-4" /></Button>
            {wf.status === 'archived'
              ? <><Button variant="outline" onClick={() => action.mutate('restore')}><Undo2 className="h-4 w-4" /> Restore</Button><Button variant="danger" onClick={() => setConfirm('delete')}><Trash2 className="h-4 w-4" /> Delete</Button></>
              : <Button variant="ghost" onClick={() => setConfirm('archive')} aria-label="Archive"><Archive className="h-4 w-4" /></Button>}
          </div>
        )}
      />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ key: 'builder', label: 'Builder' }, { key: 'runs', label: 'Runs', count: wf.stats.runs }, { key: 'versions', label: 'Versions', count: wf.versionCount }, { key: 'settings', label: 'Settings' }]} />

      {tab === 'builder' && (
        <div className="space-y-4">
          {issues.general.length > 0 && (
            <Card className="border-amber-300 dark:border-amber-800"><CardBody className="flex gap-3 text-sm"><AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" /><div><p className="font-medium">Fix these before publishing</p><ul className="mt-1 list-disc pl-5">{issues.general.map((i) => <li key={i}>{i}</li>)}</ul></div></CardBody></Card>
          )}
          <Card>
            <CardHeader title="1. Trigger" description="What starts this workflow." />
            <CardBody className="space-y-4">
              <fieldset disabled={readOnly}>
                <Field label="When">
                  <Select value={def.trigger.type} onChange={(e) => update({ ...def, trigger: { type: e.target.value, config: defaultTriggerConfig(e.target.value) } })}>
                    {Object.entries(TRIGGER_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </Select>
                </Field>
              </fieldset>
              <ConfigFields specs={TRIGGER_FIELDS[def.trigger.type] ?? []} value={def.trigger.config ?? {}} onChange={(c) => update({ ...def, trigger: { ...def.trigger, config: c } })} disabled={readOnly} />
              {['form.submitted', 'webhook.received'].includes(def.trigger.type) && <HookPanel workflowId={id} type={def.trigger.type} canManage={canManage} active={wf.status === 'active' && wf.triggerType === def.trigger.type} />}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="2. Conditions" description="Only continue when these match (customer fields, trigger data, time of day). Leave empty to always run." />
            <CardBody className="space-y-3">
              <fieldset disabled={readOnly}>
                <RuleBuilder value={def.conditions ?? emptyConds} onChange={(r) => update({ ...def, conditions: { ...(def.conditions ?? emptyConds), ...r } })} extraFields={CONTEXT_FIELDS} />
              </fieldset>
              <ConfigFields specs={[{ key: 'segmentId', label: 'And customer is in segment', kind: 'segment' }]} value={def.conditions ?? emptyConds} onChange={(c) => update({ ...def, conditions: c as WfConditions })} disabled={readOnly} />
            </CardBody>
          </Card>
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
        <Card>
          <CardBody className="space-y-4">
            <fieldset disabled={readOnly} className="space-y-4">
              <Field label="Name"><Input value={meta.name} onChange={(e) => updateMeta({ name: e.target.value })} /></Field>
              <Field label="Description"><Textarea rows={3} value={meta.description} onChange={(e) => updateMeta({ description: e.target.value })} /></Field>
              <Switch label="Allow customers to enter again" description="Off: each customer goes through this workflow once. On: again after the cooldown." checked={meta.allowReentry} onChange={(v) => updateMeta({ allowReentry: v })} disabled={readOnly} />
              {meta.allowReentry && <Field label="Cooldown (hours)"><Input type="number" min={0} value={meta.reentryCooldownHours} onChange={(e) => updateMeta({ reentryCooldownHours: Number(e.target.value) })} /></Field>}
            </fieldset>
            {canManage && <Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!dirty}><Save className="h-4 w-4" /> Save</Button>}
            <p className="text-xs text-muted">Settings apply immediately to new runs; trigger and steps apply when published. Runs already in progress keep the version they started with.</p>
          </CardBody>
        </Card>
      )}

      <Modal open={adding} onClose={() => setAdding(false)} title="Add a step" size="lg">
        <div className="space-y-4">
          {STEP_GROUPS.map((g) => (
            <div key={g.label}>
              <p className="mb-2 text-xs font-semibold uppercase text-muted">{g.label}</p>
              <div className="grid gap-2 sm:grid-cols-2">{g.types.map((t) => <Button key={t} variant="outline" className="justify-start" onClick={() => addStep(t)}>{STEP_LABELS[t]}</Button>)}</div>
            </div>
          ))}
        </div>
      </Modal>
      <Modal open={publishOpen} onClose={() => setPublishOpen(false)} title="Publish workflow" description="Validates the draft and makes it the live version. In-progress runs keep their version."
        footer={<><Button variant="ghost" onClick={() => setPublishOpen(false)}>Cancel</Button><Button onClick={() => publish.mutate(undefined)} loading={publish.isPending}><Rocket className="h-4 w-4" /> Publish</Button></>}>
        <Field label="Version note (optional)"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed?" /></Field>
        {wf.status !== 'active' && <p className="mt-3 text-sm text-muted">After publishing, activate the workflow to start listening for triggers.</p>}
      </Modal>
      {runOpen && <RunNowModal workflowId={id} onClose={() => setRunOpen(false)} />}
      <ConfirmDialog open={confirm === 'archive'} onClose={() => setConfirm(null)} onConfirm={() => action.mutate('archive')} loading={action.isPending} danger title="Archive workflow?" message="Triggers stop and every run in progress is cancelled. You can restore it later." confirmLabel="Archive" />
      <ConfirmDialog open={confirm === 'delete'} onClose={() => setConfirm(null)} onConfirm={() => remove.mutate(undefined)} loading={remove.isPending} danger title="Delete workflow?" message="This permanently deletes the workflow and its execution history." confirmLabel="Delete" />
    </RequirePermission>
  );
}

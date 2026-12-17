'use client';
import { ArrowDown, ArrowUp, GitBranch, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Checkbox, Field, Input, Select } from '@/components/ui';
import { RuleBuilder } from '@/components/shared/rule-builder';
import type { WfConditions, WfStep } from '@/types/api';
import { ConfigFields } from './config-fields';
import { CONTEXT_FIELDS, STEP_FIELDS, STEP_LABELS } from '@/components/automation/workflow-meta';

const NEXT = '__next';
const END = '__end';
const STOP = '__stop';
/** undefined ↔ "continue to the next step in the list", null ↔ "end", id ↔ jump. */
const toSel = (v: string | null | undefined, undefinedValue = NEXT) => (v === undefined ? undefinedValue : v === null ? END : v);
const fromSel = (s: string, undefinedValue = NEXT): string | null | undefined => (s === undefinedValue ? undefined : s === END ? null : s);

const TargetSelect = ({ label, value, steps, self, onChange, undefinedLabel = 'Next step in the list', undefinedValue = NEXT, hint }: {
  label: string; value: string | null | undefined; steps: WfStep[]; self: string; onChange: (v: string | null | undefined) => void; undefinedLabel?: string; undefinedValue?: string; hint?: string;
}) => (
  <Field label={label} hint={hint}>
    <Select value={toSel(value, undefinedValue)} onChange={(e) => onChange(fromSel(e.target.value, undefinedValue))}>
      <option value={undefinedValue}>{undefinedLabel}</option>
      <option value={END}>End the workflow</option>
      {steps.filter((s) => s.id !== self).map((s) => <option key={s.id} value={s.id}>Go to: {s.name || s.id}</option>)}
    </Select>
  </Field>
);

export const StepCard = ({ step, index, steps, onChange, onRemove, onMove, readOnly, issues }: {
  step: WfStep; index: number; steps: WfStep[]; onChange: (s: WfStep) => void; onRemove: () => void; onMove: (dir: -1 | 1) => void; readOnly?: boolean; issues: string[];
}) => {
  const isBranch = step.type === 'branch';
  return (
    <Card className={issues.length ? 'border-red-300 dark:border-red-800' : undefined}>
      <div className="flex flex-wrap items-center gap-2 border-b border-default px-4 py-3">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">{index + 1}</span>
        {isBranch && <GitBranch className="h-4 w-4 text-purple-600" />}
        <span className="font-medium">{STEP_LABELS[step.type] ?? step.type}</span>
        <Badge>{step.id}</Badge>
        {step.continueOnError && <Badge tone="yellow">continues on error</Badge>}
        <div className="ml-auto flex gap-1">
          <Button variant="ghost" size="icon" aria-label="Move up" disabled={readOnly || index === 0} onClick={() => onMove(-1)}><ArrowUp className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" aria-label="Move down" disabled={readOnly || index === steps.length - 1} onClick={() => onMove(1)}><ArrowDown className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" aria-label="Remove step" disabled={readOnly} onClick={onRemove}><Trash2 className="h-4 w-4" /></Button>
        </div>
      </div>
      <div className="space-y-4 p-4">
        {issues.length > 0 && <ul className="list-disc pl-5 text-sm text-red-600">{issues.map((i) => <li key={i}>{i}</li>)}</ul>}
        <fieldset disabled={readOnly} className="grid gap-3 sm:grid-cols-2">
          <Field label="Step name"><Input key={step.name ?? ''} defaultValue={step.name ?? ''} placeholder={STEP_LABELS[step.type]} onBlur={(e) => onChange({ ...step, name: e.target.value.trim() || undefined })} /></Field>
          <Field label="Step id" hint="Used for transitions and in logs.">
            <Input key={step.id} defaultValue={step.id} onBlur={(e) => {
              const id = e.target.value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 40);
              if (id && id !== step.id && !steps.some((s) => s.id === id)) onChange({ ...step, id });
            }} />
          </Field>
        </fieldset>
        {isBranch ? (
          <div className="space-y-3">
            <RuleBuilder value={step.config as WfConditions} onChange={(r) => onChange({ ...step, config: { ...step.config, ...r } })} extraFields={CONTEXT_FIELDS} />
            <ConfigFields specs={[{ key: 'segmentId', label: 'And customer is in segment', kind: 'segment' }]} value={step.config} onChange={(c) => onChange({ ...step, config: c })} disabled={readOnly} />
          </div>
        ) : (
          <ConfigFields specs={STEP_FIELDS[step.type] ?? []} value={step.config} onChange={(c) => onChange({ ...step, config: c })} disabled={readOnly} />
        )}
        <fieldset disabled={readOnly} className="grid gap-3 border-t border-default pt-3 sm:grid-cols-2">
          {isBranch ? (
            <>
              <TargetSelect label="If conditions match" value={step.onTrue} steps={steps} self={step.id} onChange={(v) => onChange({ ...step, onTrue: v })} />
              <TargetSelect label="Otherwise" value={step.onFalse} steps={steps} self={step.id} onChange={(v) => onChange({ ...step, onFalse: v })} />
            </>
          ) : (
            <>
              <TargetSelect label="Then" value={step.next} steps={steps} self={step.id} onChange={(v) => onChange({ ...step, next: v })} />
              {step.type === 'request_approval' ? (
                <TargetSelect label="If rejected" value={step.onRejected} steps={steps} self={step.id} undefinedValue={STOP} undefinedLabel="Stop the run (cancelled)" onChange={(v) => onChange({ ...step, onRejected: v })} />
              ) : (
                <Field label="On failure" hint="After retries, for permanent errors.">
                  <Checkbox label="Continue with the next step" checked={!!step.continueOnError} onChange={(e) => onChange({ ...step, continueOnError: e.target.checked || undefined })} />
                </Field>
              )}
            </>
          )}
        </fieldset>
      </div>
    </Card>
  );
};

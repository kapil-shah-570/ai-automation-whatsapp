import { Card, CardBody, CardHeader, Field, Select } from '@/components/ui';
import { TRIGGER_FIELDS, TRIGGER_LABELS, defaultTriggerConfig } from '@/components/automation/workflow-meta';
import type { WfDefinition, Workflow } from '@/types/api';
import { ConfigFields } from './config-fields';
import { HookPanel } from './hook-panel';

/** Step 1 of the builder: what starts the workflow. */
export function TriggerCard({ def, update, readOnly, wf, canManage }: { def: WfDefinition; update: (d: WfDefinition) => void; readOnly: boolean; wf: Workflow; canManage: boolean }) {
  return (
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
        {['form.submitted', 'webhook.received'].includes(def.trigger.type) && <HookPanel workflowId={wf._id} type={def.trigger.type} canManage={canManage} active={wf.status === 'active' && wf.triggerType === def.trigger.type} />}
      </CardBody>
    </Card>
  );
}

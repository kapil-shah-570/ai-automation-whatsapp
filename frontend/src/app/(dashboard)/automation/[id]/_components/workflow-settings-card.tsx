import { Save } from 'lucide-react';
import { Button, Card, CardBody, Field, Input, Switch, Textarea } from '@/components/ui';

export interface WorkflowMeta { name: string; description: string; allowReentry: boolean; reentryCooldownHours: number }

/** Name, description and re-entry rules of a workflow. */
export function WorkflowSettingsCard({ meta, updateMeta, readOnly, canManage, dirty, saving, onSave }: {
  meta: WorkflowMeta; updateMeta: (m: Partial<WorkflowMeta>) => void; readOnly: boolean; canManage: boolean; dirty: boolean; saving: boolean; onSave: () => void;
}) {
  return (
    <Card>
      <CardBody className="space-y-4">
        <fieldset disabled={readOnly} className="space-y-4">
          <Field label="Name"><Input value={meta.name} onChange={(e) => updateMeta({ name: e.target.value })} /></Field>
          <Field label="Description"><Textarea rows={3} value={meta.description} onChange={(e) => updateMeta({ description: e.target.value })} /></Field>
          <Switch label="Allow customers to enter again" description="Off: each customer goes through this workflow once. On: again after the cooldown." checked={meta.allowReentry} onChange={(v) => updateMeta({ allowReentry: v })} disabled={readOnly} />
          {meta.allowReentry && <Field label="Cooldown (hours)"><Input type="number" min={0} value={meta.reentryCooldownHours} onChange={(e) => updateMeta({ reentryCooldownHours: Number(e.target.value) })} /></Field>}
        </fieldset>
        {canManage && <Button onClick={onSave} loading={saving} disabled={!dirty}><Save className="h-4 w-4" /> Save</Button>}
        <p className="text-xs text-muted">Settings apply immediately to new runs; trigger and steps apply when published. Runs already in progress keep the version they started with.</p>
      </CardBody>
    </Card>
  );
}

import { Card, CardBody, CardHeader } from '@/components/ui';
import { RuleBuilder } from '@/components/shared/rule-builder';
import { CONTEXT_FIELDS } from '@/components/automation/workflow-meta';
import type { WfConditions, WfDefinition } from '@/types/api';
import { emptyConds } from '../_lib/empty-conditions';
import { ConfigFields } from './config-fields';

/** Step 2 of the builder: only continue when these match. */
export function ConditionsCard({ def, update, readOnly }: { def: WfDefinition; update: (d: WfDefinition) => void; readOnly: boolean }) {
  return (
    <Card>
      <CardHeader title="2. Conditions" description="Only continue when these match (customer fields, trigger data, time of day). Leave empty to always run." />
      <CardBody className="space-y-3">
        <fieldset disabled={readOnly}>
          <RuleBuilder value={def.conditions ?? emptyConds} onChange={(r) => update({ ...def, conditions: { ...(def.conditions ?? emptyConds), ...r } })} extraFields={CONTEXT_FIELDS} />
        </fieldset>
        <ConfigFields specs={[{ key: 'segmentId', label: 'And customer is in segment', kind: 'segment' }]} value={def.conditions ?? emptyConds} onChange={(c) => update({ ...def, conditions: c as WfConditions })} disabled={readOnly} />
      </CardBody>
    </Card>
  );
}

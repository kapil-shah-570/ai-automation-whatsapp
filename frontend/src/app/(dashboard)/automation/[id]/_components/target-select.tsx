import { Field, Select } from '@/components/ui';
import type { WfStep } from '@/types/api';
import { END, NEXT, fromSel, toSel } from '../_lib/step-targets';

/** "Where to go next": next step, end, or jump to another step. */
export const TargetSelect = ({ label, value, steps, self, onChange, undefinedLabel = 'Next step in the list', undefinedValue = NEXT, hint }: {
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

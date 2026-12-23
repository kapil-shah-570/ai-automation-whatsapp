'use client';
import { Field, Select } from '@/components/ui';
import type { AiChoice, AiProviderId } from '@/types/api';
import { PROVIDERS } from '../_lib/ai-providers';

/** Pick an AI: "Automatic" or one provider. Providers without a key are shown but cannot be picked. */
export function AiChoiceSelect({ label, hint, value, autoLabel, connected, disabled, onChange }: {
  label: string; hint: string; value: AiChoice; autoLabel: string; connected: Set<AiProviderId>; disabled?: boolean; onChange: (v: AiChoice) => void;
}) {
  return (
    <Field label={label} hint={hint}>
      <Select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as AiChoice)}>
        <option value="auto">{autoLabel}</option>
        {PROVIDERS.map((p) => <option key={p.id} value={p.id} disabled={!connected.has(p.id) && value !== p.id}>{p.label}{connected.has(p.id) ? '' : ' (not connected)'}</option>)}
      </Select>
    </Field>
  );
}

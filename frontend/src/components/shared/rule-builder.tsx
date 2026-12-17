'use client';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Input, Select } from '@/components/ui';
import { OPERATOR_LABELS, RULE_FIELD_LABELS, LEAD_STATUSES, CONSENT_STATUSES } from '@/constants/crm';
import type { RuleCondition, RuleSet } from '@/types/api';

const NO_VALUE = ['exists', 'not_exists'];
const LIST_OPS = ['in', 'nin'];
const DATE_FIELDS = ['createdAt', 'lastActivityAt', 'lastContactedAt', 'lastInboundAt'];
const ENUMS: Record<string, readonly string[]> = {
  leadStatus: LEAD_STATUSES, 'consent.whatsapp.status': CONSENT_STATUSES, 'consent.email.status': CONSENT_STATUSES, 'consent.sms.status': CONSENT_STATUSES,
  'communicationPreferences.doNotContact': ['true', 'false'], 'communicationPreferences.preferredChannel': ['whatsapp', 'email', 'sms', 'none'],
};
const opsFor = (field: string) =>
  DATE_FIELDS.includes(field) ? ['older_than_days', 'within_days', 'gt', 'lt', 'exists', 'not_exists']
    : field === 'tags' ? ['in', 'nin', 'exists', 'not_exists']
      : ENUMS[field] ? ['eq', 'neq', 'in', 'nin']
        : ['eq', 'neq', 'contains', 'not_contains', 'starts_with', 'in', 'nin', 'exists', 'not_exists', 'gt', 'lt'];

/** Visual editor for the backend's safe rule language. `extraFields` lets callers add context fields (e.g. automation). */
export const RuleBuilder = ({ value, onChange, extraFields = {} }: { value: RuleSet; onChange: (r: RuleSet) => void; extraFields?: Record<string, string> }) => {
  const fields = { ...RULE_FIELD_LABELS, ...extraFields };
  const set = (i: number, patch: Partial<RuleCondition>) => onChange({ ...value, conditions: value.conditions.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm">
        Match
        <Select className="w-24" aria-label="Match mode" value={value.match} onChange={(e) => onChange({ ...value, match: e.target.value as 'all' | 'any' })}><option value="all">all</option><option value="any">any</option></Select>
        of the following conditions
      </div>
      {value.conditions.map((c, i) => {
        const isList = LIST_OPS.includes(c.operator);
        const enumVals = ENUMS[c.field];
        return (
          <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-default bg-surface-2/40 p-2">
            <Select className="w-52" aria-label="Field" value={c.field} onChange={(e) => set(i, { field: e.target.value, operator: opsFor(e.target.value)[0], value: undefined })}>
              {Object.entries(fields).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              {c.field.startsWith('customFields.') && !(c.field in fields) && <option value={c.field}>{c.field}</option>}
            </Select>
            <Select className="w-48" aria-label="Operator" value={c.operator} onChange={(e) => set(i, { operator: e.target.value })}>
              {opsFor(c.field).map((o) => <option key={o} value={o}>{OPERATOR_LABELS[o]}</option>)}
            </Select>
            {!NO_VALUE.includes(c.operator) && (
              enumVals && !isList ? (
                <Select className="w-40" aria-label="Value" value={String(c.value ?? '')} onChange={(e) => set(i, { value: e.target.value })}><option value="">—</option>{enumVals.map((v) => <option key={v}>{v}</option>)}</Select>
              ) : (
                <Input
                  className="w-56" aria-label="Value"
                  type={['older_than_days', 'within_days'].includes(c.operator) ? 'number' : DATE_FIELDS.includes(c.field) ? 'date' : 'text'}
                  placeholder={isList ? 'comma-separated values' : 'value'}
                  value={Array.isArray(c.value) ? c.value.join(', ') : String(c.value ?? '')}
                  onChange={(e) => set(i, { value: isList ? e.target.value.split(',').map((x) => x.trim()).filter(Boolean) : ['older_than_days', 'within_days'].includes(c.operator) ? Number(e.target.value) : e.target.value })}
                />
              )
            )}
            <Button variant="ghost" size="icon" onClick={() => onChange({ ...value, conditions: value.conditions.filter((_, j) => j !== i) })} aria-label="Remove condition"><Trash2 className="h-4 w-4" /></Button>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => onChange({ ...value, conditions: [...value.conditions, { field: 'tags', operator: 'in', value: [] }] })}><Plus className="h-4 w-4" /> Add condition</Button>
        <Button variant="ghost" size="sm" onClick={() => { const k = prompt('Custom field key'); if (k && /^[A-Za-z0-9_]{1,50}$/.test(k)) onChange({ ...value, conditions: [...value.conditions, { field: `customFields.${k}`, operator: 'eq', value: '' }] }); }}>+ Custom field condition</Button>
      </div>
    </div>
  );
};

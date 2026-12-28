'use client';
import { useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Field, Input, Select, Switch } from '@/components/ui';
import type { IntegrationField } from '@/types/api';

/** One input of a connect form, rendered by its type (text, password, dropdown, on/off, date…). */
export function ConnectionField({ field, value, onChange, storedSecret }: {
  field: IntegrationField; value: string | boolean | undefined; onChange: (v: string | boolean) => void; storedSecret?: string;
}) {
  const [reveal, setReveal] = useState(false);
  const hint = field.secret && storedSecret ? `Saved (${storedSecret}). Leave empty to keep it.` : field.hint;
  const required = field.required && !(field.secret && storedSecret);

  if (field.type === 'toggle') {
    return <Switch checked={value === true || value === 'true'} onChange={onChange} label={field.label} description={field.hint} />;
  }
  if (field.type === 'select') {
    const current = typeof value === 'string' ? value : '';
    const options = field.options ?? [];
    return (
      <Field label={field.label} hint={hint} required={required}>
        <Select value={current} onChange={(e) => onChange(e.target.value)}>
          {!field.required && <option value="">Default</option>}
          {field.required && !current && <option value="">Choose…</option>}
          {current && !options.some((o) => o.value === current) && <option value={current}>{current}</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </Field>
    );
  }
  const type = field.secret ? (reveal ? 'text' : 'password') : field.type === 'number' ? 'number' : field.type === 'email' ? 'email' : field.type === 'url' ? 'url' : field.type === 'date' ? 'date' : 'text';
  return (
    <Field label={field.label} hint={hint} required={required}>
      <BoxInput type={type} secret={field.secret} reveal={reveal} onReveal={() => setReveal((r) => !r)} placeholder={field.placeholder} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/** Takes the id and hint that Field passes down, so the label belongs to the box itself. Secrets get a show/hide button. */
const BoxInput = ({ secret, reveal, onReveal, ...input }: InputHTMLAttributes<HTMLInputElement> & { secret?: boolean; reveal: boolean; onReveal: () => void }) => (
  <div className="relative">
    <Input {...input} autoComplete="off" spellCheck={false} className={secret ? 'pr-10' : undefined} />
    {secret && (
      <button type="button" onClick={onReveal} className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted hover:text-default" aria-label={reveal ? 'Hide' : 'Show'}>
        {reveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    )}
  </div>
);

import { Textarea } from '@/components/ui';

/** A list typed one per line or comma separated. Saves when the field loses focus. */
export const ListInput = ({ value, onChange, placeholder }: { value?: string[]; onChange: (v: string[] | undefined) => void; placeholder?: string }) => (
  <Textarea rows={2} placeholder={placeholder ?? 'One per line or comma-separated'} defaultValue={(value ?? []).join('\n')}
    onBlur={(e) => { const v = e.target.value.split(/[\n,]/).map((x) => x.trim()).filter(Boolean); onChange(v.length ? v : undefined); }} />
);

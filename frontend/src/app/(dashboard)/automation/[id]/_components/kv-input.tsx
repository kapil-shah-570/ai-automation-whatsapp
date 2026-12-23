import { Plus, Trash2 } from 'lucide-react';
import { Button, Input } from '@/components/ui';

/** Editable key → value pairs (e.g. webhook fields). */
export const KvInput = ({ value, onChange }: { value?: Record<string, string>; onChange: (v: Record<string, string> | undefined) => void }) => {
  const entries = Object.entries(value ?? {});
  const commit = (list: [string, string][]) => onChange(list.length ? Object.fromEntries(list) : undefined);
  return (
    <div className="space-y-2">
      {entries.map(([k, v], i) => (
        <div key={i} className="flex gap-2">
          <Input className="w-40" aria-label="Key" defaultValue={k} onBlur={(e) => commit(entries.map((x, j) => (j === i ? [e.target.value.trim(), x[1]] : x)) as [string, string][])} />
          <Input aria-label="Value" defaultValue={v} onBlur={(e) => commit(entries.map((x, j) => (j === i ? [x[0], e.target.value] : x)) as [string, string][])} />
          <Button variant="ghost" size="icon" aria-label="Remove" onClick={() => commit(entries.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => commit([...entries, [`field${entries.length + 1}`, '']])}><Plus className="h-4 w-4" /> Add field</Button>
    </div>
  );
};

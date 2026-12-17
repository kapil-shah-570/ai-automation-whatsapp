'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RuleBuilder } from '@/components/shared/rule-builder';
import { Button, Field, Input, Modal, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatNumber } from '@/lib/utils';
import type { Customer, RuleSet, Segment } from '@/types/api';

export function SegmentEditor({ segment, onClose }: { segment: Segment | null; onClose: () => void }) {
  const [name, setName] = useState(segment?.name ?? '');
  const [description, setDescription] = useState(segment?.description ?? '');
  const [rules, setRules] = useState<RuleSet>(segment?.rules ?? { match: 'all', conditions: [{ field: 'tags', operator: 'in', value: [] }] });
  const [debounced, setDebounced] = useState(rules);
  useEffect(() => { const t = setTimeout(() => setDebounced(rules), 400); return () => clearTimeout(t); }, [rules]);
  const preview = useQuery({ queryKey: ['segment-preview', debounced], queryFn: () => api.post<{ count: number; sample: Customer[] }>('/segments/preview', { rules: debounced }), retry: false });
  const save = useMutationToast((body: object) => (segment ? api.patch(`/segments/${segment._id}`, body) : api.post('/segments', body)), { success: 'Segment saved', invalidate: [['segments']], onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title={segment ? 'Edit segment' : 'New segment'} size="xl" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate({ name, description, rules })} loading={save.isPending} disabled={!name.trim()}>Save segment</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" required><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Description"><Textarea rows={1} className="min-h-9" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      </div>
      <div className="mt-5"><RuleBuilder value={rules} onChange={setRules} /></div>
      <div className="mt-5 rounded-lg border border-default p-3">
        <p className="text-sm font-medium">{preview.isError ? <span className="text-red-600">Rules are incomplete or invalid</span> : <>Matches <b>{formatNumber(preview.data?.count)}</b> customer(s)</>}</p>
        {!!preview.data?.sample.length && <ul className="mt-2 grid gap-1 text-xs text-muted sm:grid-cols-2">{preview.data.sample.map((c) => <li key={c._id}>{c.fullName} · {c.email ?? c.phone}</li>)}</ul>}
      </div>
    </Modal>
  );
}

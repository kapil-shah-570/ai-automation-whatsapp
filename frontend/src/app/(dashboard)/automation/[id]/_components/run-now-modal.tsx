'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Zap } from 'lucide-react';
import { Button, Field, Input, Modal, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { Customer } from '@/types/api';

export const RunNowModal = ({ workflowId, onClose }: { workflowId: string; onClose: () => void }) => {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [payload, setPayload] = useState('{\n  "text": ""\n}');
  const [jsonError, setJsonError] = useState('');
  const customers = useQuery({ queryKey: ['wf-run-customers', search], queryFn: () => api.list<Customer>(`/customers?limit=10&search=${encodeURIComponent(search)}`), enabled: search.length >= 2 });
  const run = useMutationToast((body: unknown) => api.post<{ runId: string }>(`/automation/workflows/${workflowId}/run`, body), { success: 'Run started', onSuccess: (r) => router.push(`/automation/runs/${r.runId}`) });
  const start = () => {
    let p: unknown = {};
    try { p = payload.trim() ? JSON.parse(payload) : {}; } catch { setJsonError('Payload must be valid JSON'); return; }
    run.mutate({ customerId: customerId || undefined, payload: p });
  };
  return (
    <Modal open onClose={onClose} title="Run now" description="Runs the live version immediately. Real messages are sent if the workflow sends messages (consent and limits still apply)."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={start} loading={run.isPending}><Zap className="h-4 w-4" /> Start run</Button></>}>
      <div className="space-y-4">
        <Field label="Customer (optional)">
          <Input placeholder="Search name, phone or email…" value={search} onChange={(e) => { setSearch(e.target.value); setCustomerId(''); }} />
          {customers.data && search.length >= 2 && (
            <ul className="mt-2 max-h-48 overflow-y-auto rounded border border-default">
              {customers.data.data.map((c) => (
                <li key={c._id}><button type="button" className={`w-full px-3 py-2 text-left text-sm hover:bg-surface-2 ${customerId === c._id ? 'bg-brand-50 dark:bg-brand-900/30' : ''}`} onClick={() => setCustomerId(c._id)}>{c.fullName} <span className="text-muted">{c.phone ?? c.email}</span></button></li>
              ))}
              {!customers.data.data.length && <li className="px-3 py-2 text-sm text-muted">No matches</li>}
            </ul>
          )}
        </Field>
        <Field label="Trigger data (JSON)" hint="Available as {{trigger.*}} in steps and conditions." error={jsonError}>
          <Textarea rows={5} className="font-mono text-xs" value={payload} onChange={(e) => { setPayload(e.target.value); setJsonError(''); }} />
        </Field>
      </div>
    </Modal>
  );
};

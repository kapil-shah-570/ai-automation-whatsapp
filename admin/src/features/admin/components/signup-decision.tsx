'use client';
import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { Button, Field, Modal, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { Signup } from '../lib/types';

const CHANGED = [['admin-signups'], ['admin-account']];
type Decided = { email: string; emailDelivered: boolean };
const told = (r: Decided) => (r.emailDelivered ? `We emailed ${r.email}.` : `The email to ${r.email} could not be sent, so please tell them yourself.`);

/** Accept or reject one signup. The person can sign in only after Accept. */
export function SignupDecision({ signup }: { signup: Signup }) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const accept = useMutationToast(() => api.post<Decided>(`/admin/signups/${signup.id}/accept`), { success: (r) => `Accepted. ${told(r)}`, invalidate: CHANGED });
  const reject = useMutationToast(() => api.post<Decided>(`/admin/signups/${signup.id}/reject`, { reason: reason.trim() || undefined }), { success: (r) => `Rejected. ${told(r)}`, invalidate: CHANGED, onSuccess: () => setAsking(false) });
  return (
    <div className="flex gap-2">
      <Button size="sm" loading={accept.isPending} onClick={() => accept.mutate(undefined)}><Check className="h-4 w-4" /> Accept</Button>
      {signup.status === 'pending' && <Button size="sm" variant="outline" onClick={() => setAsking(true)}><X className="h-4 w-4" /> Reject</Button>}
      <Modal open={asking} onClose={() => setAsking(false)} size="sm" title={`Reject ${signup.fullName}?`} footer={<>
        <Button variant="outline" onClick={() => setAsking(false)}>Cancel</Button>
        <Button variant="danger" loading={reject.isPending} onClick={() => reject.mutate(undefined)}>Reject</Button>
      </>}>
        <p className="mb-3 text-left text-sm text-muted">They cannot sign in. You can still accept them later.</p>
        <Field label="Reason (optional, sent to the person)"><Textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}

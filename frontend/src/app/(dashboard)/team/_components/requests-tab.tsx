'use client';
import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { SearchInput } from '@/components/shared/search-input';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, EmptyState, Field, Modal, Select, Textarea } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatDateTime } from '@/lib/utils';
import { METHOD_LABELS, type SignupRequest } from '../_lib/utils';

const CHANGED = [['signup-requests'], ['signup-requests-count']];
type Decided = { email: string; emailDelivered: boolean };
const told = (r: Decided) => (r.emailDelivered ? `We emailed ${r.email}.` : `The email to ${r.email} could not be sent, so please tell them yourself.`);

/** People who signed up by themselves. They can sign in only after Accept. */
export function RequestsTab() {
  const list = usePagedList<SignupRequest>('signup-requests', '/admin/signups', { status: 'pending' }, 25);
  const [rejecting, setRejecting] = useState<SignupRequest | null>(null);
  const [reason, setReason] = useState('');
  const close = () => { setRejecting(null); setReason(''); };
  const accept = useMutationToast((id: string) => api.post<Decided>(`/admin/signups/${id}/accept`), { success: (r) => `Accepted. ${told(r)}`, invalidate: CHANGED });
  const reject = useMutationToast((v: { id: string; reason?: string }) => api.post<Decided>(`/admin/signups/${v.id}/reject`, { reason: v.reason }), { success: (r) => `Rejected. ${told(r)}`, invalidate: CHANGED, onSuccess: close });
  const waiting = list.params.status === 'pending';
  const columns: Column<SignupRequest>[] = [
    { key: 'person', header: 'Person', cell: (s) => <div><p className="font-medium">{s.fullName}</p><p className="text-xs text-muted">{s.email}</p>{s.phone && <p className="text-xs text-muted">{s.phone}</p>}</div> },
    { key: 'org', header: 'Organization', cell: (s) => s.organization },
    { key: 'when', header: 'Signed up', cell: (s) => <div className="space-y-1"><p className="whitespace-nowrap">{formatDateTime(s.createdAt)}</p><Badge tone={s.method === 'google' ? 'blue' : 'gray'}>{METHOD_LABELS[s.method ?? ''] ?? 'Other'}</Badge></div> },
    ...(waiting ? [] : [{ key: 'decided', header: 'Rejected', cell: (s: SignupRequest) => <div className="text-xs text-muted"><p>{formatDateTime(s.decidedAt)}{s.decidedBy && ` by ${s.decidedBy}`}</p>{s.rejectReason && <p>Reason: {s.rejectReason}</p>}</div> }]),
    { key: 'actions', header: '', className: 'text-right', cell: (s) => (
      <div className="flex justify-end gap-2">
        <Button size="sm" loading={accept.isPending && accept.variables === s.id} onClick={() => accept.mutate(s.id)}><Check className="h-4 w-4" /> Accept</Button>
        {waiting && <Button size="sm" variant="outline" onClick={() => setRejecting(s)}><X className="h-4 w-4" /> Reject</Button>}
      </div>
    ) },
  ];
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-default p-4">
        <div className="w-64"><SearchInput value={String(list.params.search ?? '')} onChange={(search) => list.set({ search: search || undefined })} placeholder="Name, email, phone, organization" /></div>
        <Select aria-label="Show requests" className="w-40" value={String(list.params.status)} onChange={(e) => list.set({ status: e.target.value })}>
          <option value="pending">Waiting</option><option value="rejected">Rejected</option>
        </Select>
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(s) => s.id} loading={list.isLoading} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage}
        empty={<EmptyState title={waiting ? 'No one is waiting' : 'No rejected signups'} description={waiting ? 'New signups appear here. They can use the app only after you accept them.' : undefined} />} />
      <Modal open={!!rejecting} onClose={close} size="sm" title={`Reject ${rejecting?.fullName ?? ''}?`} footer={<>
        <Button variant="outline" onClick={close}>Cancel</Button>
        <Button variant="danger" loading={reject.isPending} onClick={() => rejecting && reject.mutate({ id: rejecting.id, reason: reason.trim() || undefined })}>Reject</Button>
      </>}>
        <p className="mb-3 text-sm text-muted">They cannot sign in. You can still accept them later.</p>
        <Field label="Reason (optional, sent to the person)"><Textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
    </Card>
  );
}

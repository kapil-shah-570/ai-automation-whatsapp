'use client';
import { useState } from 'react';
import { Send, Trash2 } from 'lucide-react';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Button, Card, EmptyState, Modal, Select, StatusBadge } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatDate } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import { roleLabel, type Invitation, type RolesInfo, type SentInvitation } from '../_lib/utils';
import { InviteLink } from './invite-link';

/** Every invitation and what became of it. Waiting and expired ones can be sent again or cancelled. */
export function InvitationsTab({ roles, query }: { roles?: RolesInfo; query: { data?: Invitation[]; isLoading: boolean; error: unknown; refetch: () => void } }) {
  const [show, setShow] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const resend = useMutationToast((id: string) => api.post<SentInvitation>(`/users/invitations/${id}/resend`), {
    invalidate: [['invitations']],
    onSuccess: (r) => { if (r.emailDelivered) toast.success('Invitation sent again', r.email); else setLink(r.inviteLink ?? null); },
  });
  const cancel = useMutationToast((id: string) => api.delete(`/users/invitations/${id}`), { success: 'Invitation cancelled', invalidate: [['invitations']] });
  const columns: Column<Invitation>[] = [
    { key: 'email', header: 'Email', cell: (i) => <span className="font-medium">{i.email}</span> },
    { key: 'role', header: 'Role', cell: (i) => roleLabel(roles, i.role) },
    { key: 'status', header: 'Status', cell: (i) => <StatusBadge status={i.status} /> },
    { key: 'by', header: 'Invited', cell: (i) => <div className="whitespace-nowrap"><p>{formatDate(i.createdAt)}</p>{i.invitedBy && <p className="text-xs text-muted">by {i.invitedBy}</p>}</div> },
    { key: 'until', header: 'Joined or valid until', className: 'whitespace-nowrap', cell: (i) => <span className="text-muted">{i.status === 'cancelled' ? '—' : i.acceptedAt ? `Joined ${formatDate(i.acceptedAt)}` : formatDate(i.expiresAt)}</span> },
    { key: 'actions', header: '', className: 'text-right', cell: (i) => (i.status === 'pending' || i.status === 'expired') && (
      <div className="flex justify-end gap-1">
        <Button size="sm" variant="outline" loading={resend.isPending && resend.variables === i.id} onClick={() => resend.mutate(i.id)}><Send className="h-4 w-4" /> Send again</Button>
        <Button size="sm" variant="ghost" onClick={() => cancel.mutate(i.id)} aria-label={`Cancel invitation for ${i.email}`}><Trash2 className="h-4 w-4" /></Button>
      </div>
    ) },
  ];
  return (
    <Card>
      <div className="border-b border-default p-4">
        <Select aria-label="Show invitations" className="w-44" value={show} onChange={(e) => setShow(e.target.value)}>
          <option value="">All invitations</option><option value="pending">Waiting</option><option value="accepted">Joined</option><option value="expired">Expired</option><option value="cancelled">Cancelled</option>
        </Select>
      </div>
      <DataTable columns={columns} rows={query.data?.filter((i) => !show || i.status === show)} rowKey={(i) => i.id} loading={query.isLoading} error={query.error} onRetry={query.refetch}
        empty={<EmptyState title="No invitations here" description="Press Invite to add someone to your team." />} />
      <Modal open={!!link} onClose={() => setLink(null)} title="Share the invitation link">{link && <InviteLink link={link} />}</Modal>
    </Card>
  );
}

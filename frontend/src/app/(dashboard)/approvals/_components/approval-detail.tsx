'use client';
import { WrittenWhatsAppPreview } from '@/components/compose/previews';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, Field, Modal, PageLoader, StatusBadge, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime, formatNumber, timeAgo, titleCase } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';
import type { Approval } from '@/types/api';
import { RESOURCE_LINK } from '../_lib/utils';

export function ApprovalDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const can = usePermission();
  const me = useAuthStore((s) => s.me?.user);
  const q = useQuery({ queryKey: ['approval', id], queryFn: () => api.get<Approval>(`/approvals/${id}`) });
  const [note, setNote] = useState('');
  const [comment, setComment] = useState('');
  const decide = useMutationToast((status: string) => api.post(`/approvals/${id}/decision`, { status, note: note || undefined }), { success: 'Decision recorded', invalidate: [['approvals'], ['approval', id], ['campaigns']], onSuccess: onClose });
  const addComment = useMutationToast(() => api.post(`/approvals/${id}/comments`, { body: comment }), { invalidate: [['approval', id]], onSuccess: () => setComment('') });
  const a = q.data;
  const snap = a?.snapshot as { channel?: string; estimate?: { total: number; reachable: number; optedIn: number }; content?: { email?: { subject?: string; html?: string }; whatsapp?: { type?: string; text?: string; template?: { name: string } } }; scheduledAt?: string } | undefined;
  const own = a?.requestedBy?._id === me?.id;
  return (
    <Modal open onClose={onClose} title={a?.title ?? 'Approval'} size="xl" footer={a?.status === 'pending' && can('approvals:decide') ? <>
      <Button variant="outline" onClick={() => decide.mutate('changes_requested')} loading={decide.isPending}>Request changes</Button>
      <Button variant="danger" onClick={() => decide.mutate('rejected')} loading={decide.isPending}>Reject</Button>
      <Button onClick={() => decide.mutate('approved')} loading={decide.isPending}>Approve</Button>
    </> : <Button variant="outline" onClick={onClose}>Close</Button>}>
      {!a ? <PageLoader /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm"><StatusBadge status={a.status} /><span className="text-muted">Requested by {a.requestedBy?.fullName ?? 'system'} · {formatDateTime(a.createdAt)}</span>
            {RESOURCE_LINK[a.type] && <Link className="text-brand-600 underline" href={RESOURCE_LINK[a.type]!(a.resourceId)}>Open {titleCase(a.type)}</Link>}</div>
          {a.decidedBy && <p className="text-sm">Decided by <b>{a.decidedBy.fullName}</b> {a.decidedAt && formatDateTime(a.decidedAt)}{a.decisionNote && <>: “{a.decisionNote}”</>}</p>}
          {snap?.estimate && <div className="flex gap-2"><Badge>{formatNumber(snap.estimate.total)} matched</Badge><Badge tone="blue">{formatNumber(snap.estimate.reachable)} reachable</Badge><Badge tone="green">{formatNumber(snap.estimate.optedIn)} opted in</Badge>{snap.scheduledAt && <Badge tone="purple">Scheduled {formatDateTime(snap.scheduledAt)}</Badge>}</div>}
          {snap?.content?.email && <Card><CardHeader title={`Subject: ${snap.content.email.subject ?? ''}`} /><CardBody><iframe title="Email content" sandbox="" className="h-72 w-full rounded border border-default bg-white" srcDoc={snap.content.email.html} /></CardBody></Card>}
          {snap?.content?.whatsapp?.template && <p className="text-sm">WhatsApp template: <b>{snap.content.whatsapp.template.name}</b></p>}
          {snap?.content?.whatsapp?.type === 'text' && snap.content.whatsapp.text && <WrittenWhatsAppPreview text={snap.content.whatsapp.text} />}
          {!snap?.content && a.snapshot && <pre className="max-h-72 overflow-auto rounded bg-surface-2 p-3 text-xs">{JSON.stringify(a.snapshot, null, 2)}</pre>}
          {a.status === 'pending' && can('approvals:decide') && <Field label="Decision note (sent to the requester)"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
          {own && a.status === 'pending' && <p className="text-xs text-muted">You requested this. You can only approve it yourself if no other approver exists in the organization.</p>}
          <div>
            <p className="mb-2 text-sm font-medium">Comments</p>
            <ul className="mb-2 space-y-2">{a.comments.map((cm) => <li key={cm._id} className="rounded bg-surface-2 p-2 text-sm"><b>{cm.userId?.fullName ?? 'User'}</b> <span className="text-xs text-muted">{timeAgo(cm.at)}</span><p>{cm.body}</p></li>)}</ul>
            <div className="flex gap-2"><Textarea rows={1} className="min-h-9" placeholder="Add a comment…" value={comment} onChange={(e) => setComment(e.target.value)} /><Button variant="outline" onClick={() => addComment.mutate(undefined)} disabled={!comment.trim()} loading={addComment.isPending}>Post</Button></div>
          </div>
        </div>
      )}
    </Modal>
  );
}

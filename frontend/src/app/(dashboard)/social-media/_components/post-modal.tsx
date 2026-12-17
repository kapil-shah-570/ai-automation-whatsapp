'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { Button, ConfirmDialog, Field, Input, Modal, PageLoader, StatusBadge } from '@/components/ui';
import { Composer, PLATFORM_LABEL } from '@/components/social/composer';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime } from '@/lib/utils';
import type { SocialPost } from '@/types/api';

export function PostModal({ id, onClose }: { id: string; onClose: () => void }) {
  const can = usePermission();
  const q = useQuery({ queryKey: ['social-post', id], queryFn: () => api.get<SocialPost>(`/social/posts/${id}`), refetchInterval: (qq) => (['scheduled', 'publishing'].includes(qq.state.data?.status ?? '') ? 4000 : false) });
  const [editing, setEditing] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [at, setAt] = useState('');
  const [del, setDel] = useState(false);
  const inv = [['social-posts'], ['social-post', id]];
  const submit = useMutationToast((scheduledAt?: string) => api.post<{ approvalRequired: boolean }>(`/social/posts/${id}/submit`, scheduledAt ? { scheduledAt } : {}), { success: (r) => (r.approvalRequired ? 'Sent for approval' : 'Scheduled for publishing'), invalidate: inv, onSuccess: () => setScheduling(false) });
  const cancel = useMutationToast(() => api.post(`/social/posts/${id}/cancel`), { success: 'Cancelled', invalidate: inv });
  const remove = useMutationToast(() => api.delete(`/social/posts/${id}`), { success: 'Deleted', invalidate: inv, onSuccess: onClose });
  if (!q.data) return <Modal open onClose={onClose} title="Post"><PageLoader /></Modal>;
  const p = q.data;
  const editable = ['draft', 'changes_requested', 'rejected', 'failed'].includes(p.status);
  if (editing) return <Composer post={p} onClose={() => setEditing(false)} />;
  return (
    <Modal open onClose={onClose} title="Social post" size="lg" footer={<>
      {editable && can('social:manage') && <Button variant="ghost" onClick={() => setDel(true)}>Delete</Button>}
      {editable && can('social:manage') && <Button variant="outline" onClick={() => setEditing(true)}>Edit</Button>}
      {['pending_approval', 'scheduled'].includes(p.status) && can('social:publish') && <Button variant="danger" onClick={() => cancel.mutate(undefined)} loading={cancel.isPending}>Cancel</Button>}
      {editable && can('social:publish') && <><Button variant="outline" onClick={() => setScheduling(true)}>Schedule…</Button><Button onClick={() => submit.mutate(undefined)} loading={submit.isPending}>{p.status === 'failed' ? 'Retry publishing' : 'Publish'}</Button></>}
    </>}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2"><StatusBadge status={p.status} />{p.scheduledAt && <span className="text-muted">Scheduled {formatDateTime(p.scheduledAt)}</span>}{p.status === 'pending_approval' && <Link className="text-brand-600 underline" href={`/approvals?id=${p.approvalId}`}>View approval</Link>}</div>
        {p.mediaUrl && <img src={p.mediaUrl} alt="Post image" className="max-h-64 rounded border border-default object-contain" />}
        <p className="whitespace-pre-wrap rounded bg-surface-2 p-3">{p.text}</p>
        {p.link && <a className="text-brand-600 underline" href={p.link} target="_blank" rel="noreferrer">{p.link}</a>}
        <ul className="divide-y divide-[var(--border)] rounded border border-default">{p.targets.map((t) => <li key={t._id} className="flex flex-wrap items-center gap-2 px-3 py-2">
          <b>{PLATFORM_LABEL[t.provider]}</b><span className="text-muted">{t.accountLabel}</span><StatusBadge status={t.status === 'pending' ? 'pending' : t.status} />
          {t.metrics?.updatedAt && <span className="text-xs">{t.metrics.likes ?? 0} ♥ · {t.metrics.comments ?? 0} 💬{t.metrics.shares != null ? ` · ${t.metrics.shares} shares` : ''}</span>}
          {t.url && <a className="ml-auto flex items-center gap-1 text-xs text-brand-600" href={t.url} target="_blank" rel="noreferrer">View <ExternalLink className="h-3 w-3" /></a>}
          {t.error && <p className="w-full text-xs text-red-600">{t.error}</p>}
        </li>)}</ul>
        {scheduling && <div className="flex items-end gap-2"><Field label="Publish at (local time)"><Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></Field><Button onClick={() => submit.mutate(new Date(at).toISOString())} disabled={!at} loading={submit.isPending}>Schedule</Button></div>}
      </div>
      <ConfirmDialog open={del} onClose={() => setDel(false)} onConfirm={() => remove.mutate(undefined)} danger title="Delete post?" message="This removes the draft. Nothing has been published." loading={remove.isPending} />
    </Modal>
  );
}

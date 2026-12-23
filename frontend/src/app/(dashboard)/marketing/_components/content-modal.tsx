'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, Megaphone, RefreshCw, Send, Sparkles, Trash2 } from 'lucide-react';
import { Badge, Button, ConfirmDialog, Field, Input, Modal, PageLoader, StatusBadge, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime } from '@/lib/utils';
import { Composer } from '@/components/social/composer';
import type { ContentVersion, MarketingContent } from '@/types/api';
import { ToCampaign } from './to-campaign';
import { ToTemplate } from './to-template';
import { VersionView } from './version-view';
import { typeLabel } from '../_lib/utils';

/** WhatsApp and email templates are ready as soon as they are generated (unless an admin turns on their approval rule). */
const TEMPLATE_TYPES = ['whatsapp_message', 'email_campaign', 'subject_lines', 'cta_variants'];

export function ContentModal({ id, onClose }: { id: string; onClose: () => void }) {
  const can = usePermission();
  const q = useQuery({ queryKey: ['marketing', id], queryFn: () => api.get<MarketingContent>(`/marketing/${id}`) });
  const [mode, setMode] = useState<'view' | 'edit' | 'regen' | 'campaign' | 'template' | 'history' | 'social'>('view');
  const [instructions, setInstructions] = useState('');
  const [edit, setEdit] = useState<Partial<ContentVersion>>({});
  const inv = [['marketing'], ['marketing', id]];
  const regen = useMutationToast(() => api.post(`/marketing/${id}/regenerate`, { instructions: instructions || undefined }), { success: 'New version generated', invalidate: inv, onSuccess: () => { setMode('view'); setInstructions(''); } });
  const save = useMutationToast(() => api.put(`/marketing/${id}/content`, edit), { success: 'Saved as a new version', invalidate: inv, onSuccess: () => setMode('view') });
  const submit = useMutationToast(() => api.post<{ approvalRequired: boolean }>(`/marketing/${id}/submit`), { success: (r) => (r.approvalRequired ? 'Sent for approval' : 'Ready to use'), invalidate: inv });
  const restore = useMutationToast((n: number) => api.post(`/marketing/${id}/restore/${n}`), { success: 'Version restored', invalidate: inv, onSuccess: () => setMode('view') });
  const archive = useMutationToast(() => api.post(`/marketing/${id}/archive`), { success: 'Archived', invalidate: inv, onSuccess: onClose });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = useMutationToast(() => api.delete(`/marketing/${id}`), { success: 'Deleted', invalidate: [['marketing']], onSuccess: onClose });
  if (!q.data) return <Modal open onClose={onClose} title="Loading…"><PageLoader /></Modal>;
  const c = q.data;
  const v = c.versions.find((x) => x.n === c.currentVersion)!;
  const isTemplate = TEMPLATE_TYPES.includes(c.type);
  const mine = c.canEdit !== false; // creator or admin
  // Templates stay editable after use (the campaign keeps its own copy); other content locks once used.
  const editable = mine && !(isTemplate ? ['pending_approval', 'archived'] : ['pending_approval', 'used', 'archived']).includes(c.status);
  const approved = c.status === 'approved' || c.status === 'used';
  return (
    <>
    <Modal open onClose={onClose} title={c.title} description={`${typeLabel(c.type)} · version ${v.n} (${v.source === 'ai' ? 'AI' : 'edited'})`} size="xl" footer={mode === 'view' ? <>
      {mine && <Button variant="ghost" className="text-red-600" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Delete</Button>}
      {editable && <Button variant="ghost" onClick={() => archive.mutate(undefined)}>Archive</Button>}
      <Button variant="outline" onClick={() => setMode('history')}><History className="h-4 w-4" /> History</Button>
      {editable && <Button variant="outline" onClick={() => { setEdit({ title: v.title, body: v.body, subject: v.subject, cta: v.cta, header: v.header, footer: v.footer, metaDescription: v.metaDescription, slug: v.slug }); setMode('edit'); }}>Edit</Button>}
      {editable && <Button variant="outline" onClick={() => setMode('regen')}><RefreshCw className="h-4 w-4" /> Regenerate</Button>}
      {editable && !approved && <Button onClick={() => submit.mutate(undefined)} loading={submit.isPending}><Send className="h-4 w-4" /> {isTemplate ? 'Mark ready to use' : 'Submit for approval'}</Button>}
      {approved && c.type === 'email_campaign' && can('campaigns:write') && <Button onClick={() => setMode('campaign')}><Megaphone className="h-4 w-4" /> Create campaign</Button>}
      {approved && c.type === 'whatsapp_message' && can('campaigns:write') && <Button onClick={() => setMode('template')}>Create WhatsApp template</Button>}
      {approved && ['social_post', 'offer', 'ad_copy'].includes(c.type) && can('social:manage') && <Button onClick={() => setMode('social')}>Create social post</Button>}
    </> : <Button variant="outline" onClick={() => setMode('view')}>Back</Button>}>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs"><StatusBadge status={c.status} />{c.status === 'pending_approval' && <Link href={`/approvals?id=${c.approvalId}`} className="text-brand-600 underline">View approval</Link>}{c.usedIn.map((u) => <Link key={String(u.id)} href={u.kind === 'campaign' ? `/campaigns/${u.id}` : '/social-media'} className="text-brand-600 underline">Used in {u.kind.replace('_', ' ')}</Link>)}</div>
      {mode === 'view' && <VersionView v={v} type={c.type} />}
      {mode === 'edit' && <div className="space-y-3">
        <Field label="Title"><Input value={edit.title ?? ''} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
        {v.subject !== undefined && <Field label="Subject"><Input value={edit.subject ?? ''} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} /></Field>}
        {(v.header !== undefined || c.type === 'whatsapp_message') && <Field label="Header" hint="Bold headline above the WhatsApp message (max 60 characters)"><Input maxLength={60} value={edit.header ?? ''} onChange={(e) => setEdit({ ...edit, header: e.target.value })} /></Field>}
        {v.body !== undefined && <Field label="Body" hint={c.type === 'whatsapp_message' ? 'WhatsApp formatting: *bold*, _italic_, “• ” for a list' : /<\/?[a-z]/i.test(v.body ?? '') ? 'HTML: the preview shows how it looks' : undefined}><Textarea rows={12} className={/<\/?[a-z]/i.test(v.body ?? '') ? 'font-mono text-xs' : undefined} value={edit.body ?? ''} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></Field>}
        {(v.footer !== undefined || c.type === 'whatsapp_message') && <Field label="Footer" hint="Small print under the message (max 60 characters)"><Input maxLength={60} value={edit.footer ?? ''} onChange={(e) => setEdit({ ...edit, footer: e.target.value })} /></Field>}
        {c.type === 'blog_post' && <>
          <Field label="Meta description" hint={`For Google results: 140-160 characters (now ${(edit.metaDescription ?? '').length})`}><Textarea rows={2} maxLength={300} value={edit.metaDescription ?? ''} onChange={(e) => setEdit({ ...edit, metaDescription: e.target.value })} /></Field>
          <Field label="Page address (slug)"><Input value={edit.slug ?? ''} onChange={(e) => setEdit({ ...edit, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-') })} /></Field>
        </>}
        {v.cta !== undefined && <Field label="CTA"><Input value={edit.cta ?? ''} onChange={(e) => setEdit({ ...edit, cta: e.target.value })} /></Field>}
        <Button onClick={() => save.mutate(undefined)} loading={save.isPending}>Save as new version</Button>
      </div>}
      {mode === 'regen' && <div className="space-y-3"><Field label="What should change?" hint="Optional, e.g. “shorter”, “more formal”, “mention free delivery”"><Textarea rows={3} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></Field><Button onClick={() => regen.mutate(undefined)} loading={regen.isPending}><Sparkles className="h-4 w-4" /> Generate new version</Button></div>}
      {mode === 'history' && <ul className="space-y-3">{[...c.versions].reverse().map((x) => <li key={x.n} className="rounded border border-default p-3"><div className="mb-2 flex items-center gap-2 text-xs"><Badge tone={x.n === c.currentVersion ? 'blue' : 'gray'}>v{x.n}</Badge><span>{x.source === 'ai' ? 'AI' : 'Edited'}{x.createdBy ? ` by ${x.createdBy.fullName}` : ''} · {formatDateTime(x.createdAt)}</span>{x.instructions && <span className="text-muted">“{x.instructions}”</span>}{editable && x.n !== c.currentVersion && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => restore.mutate(x.n)}>Restore</Button>}</div><VersionView v={x} type={c.type} /></li>)}</ul>}
      {mode === 'campaign' && <ToCampaign id={id} onDone={onClose} />}
      {mode === 'template' && <ToTemplate id={id} onDone={() => setMode('view')} />}
      {mode === 'social' && <Composer fromMarketingId={id} initialText={[v.body, v.cta, v.hashtags?.join(' ')].filter(Boolean).join('\n\n')} onClose={() => setMode('view')} />}
    </Modal>
    <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={() => remove.mutate(undefined)} loading={remove.isPending} danger confirmLabel="Delete"
      title={`Delete “${c.title}”?`} message="This deletes it and all its versions. Campaigns and posts already made from it keep their own copy." />
    </>
  );
}

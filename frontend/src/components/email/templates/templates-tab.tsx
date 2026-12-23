'use client';
import { useState } from 'react';
import { Copy, Pencil, Plus, Trash2, Wand2 } from 'lucide-react';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, ConfirmDialog } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime, titleCase } from '@/lib/utils';
import type { EmailTemplate } from '@/types/api';
import { TemplateEditor } from './template-editor';

/** Email templates: no approval needed. Edit and delete your own (admins: any). */
export function TemplatesTab() {
  const can = usePermission();
  const list = usePagedList<EmailTemplate>('email-templates', '/email/templates');
  const [editing, setEditing] = useState<EmailTemplate | 'new' | null>(null);
  const [deleting, setDeleting] = useState<EmailTemplate | null>(null);
  const del = useMutationToast((id: string) => api.delete(`/email/templates/${id}`), { success: 'Template deleted', invalidate: [['email-templates']], onSuccess: () => setDeleting(null) });
  const mayEdit = (t: EmailTemplate) => can('campaigns:write') && t.canEdit !== false;
  // Copies never change the original. "New design" moves an old HTML template's words into the editor with the brand design.
  const duplicate = useMutationToast((v: { id: string; restyle: boolean }) => api.post<EmailTemplate>(`/email/templates/${v.id}/duplicate`, { restyle: v.restyle }), {
    success: (d) => `Saved as “${d.name}”`, invalidate: [['email-templates']], onSuccess: (d) => setEditing(d),
  });
  const columns: Column<EmailTemplate>[] = [
    { key: 'name', header: 'Name', cell: (t) => <span className="font-medium">{t.name}</span> },
    { key: 'subject', header: 'Subject', cell: (t) => <span className="text-sm">{t.subject}</span> },
    { key: 'category', header: 'Category', cell: (t) => <Badge tone="blue">{titleCase(t.category)}</Badge> },
    { key: 'design', header: 'Design', cell: (t) => (t.source ? <Badge tone="green">{t.design === 'branded' ? 'Branded' : 'Letter'}</Badge> : <Badge tone="gray">HTML</Badge>) },
    { key: 'by', header: 'Made by', cell: (t) => <span className="text-xs text-muted">{t.createdBy?.fullName ?? '—'}</span> },
    { key: 'updatedAt', header: 'Updated', cell: (t) => <span className="text-xs text-muted">{formatDateTime(t.updatedAt)}</span> },
    { key: 'a', header: '', cell: (t) => can('campaigns:write') && <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      {!t.source && <Button size="icon" variant="ghost" aria-label="Copy with the new design" title="Copy with the new design (the original stays as it is)" loading={duplicate.isPending && duplicate.variables?.id === t._id && duplicate.variables.restyle} onClick={() => duplicate.mutate({ id: t._id, restyle: true })}><Wand2 className="h-4 w-4" /></Button>}
      <Button size="icon" variant="ghost" aria-label="Make a copy" title="Make a copy" onClick={() => duplicate.mutate({ id: t._id, restyle: false })}><Copy className="h-4 w-4" /></Button>
      {mayEdit(t) && <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEditing(t)}><Pencil className="h-4 w-4" /></Button>}
      {mayEdit(t) && <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setDeleting(t)}><Trash2 className="h-4 w-4" /></Button>}
    </div> },
  ];
  return (
    <>
      {can('campaigns:write') && <div className="mb-4 flex justify-end"><Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> New template</Button></div>}
      <Card><DataTable columns={columns} rows={list.rows} rowKey={(t) => t._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={(t) => mayEdit(t) && setEditing(t)} empty="No email templates yet." /></Card>
      {editing && <TemplateEditor t={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && del.mutate(deleting._id)} danger title="Delete template?" message="Campaigns already created keep their own copy of the content." loading={del.isPending} />
    </>
  );
}

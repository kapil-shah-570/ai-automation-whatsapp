'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, ConfirmDialog } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime, titleCase } from '@/lib/utils';
import type { EmailTemplate } from '@/types/api';
import { TemplateEditor } from './template-editor';

export function TemplatesTab() {
  const can = usePermission();
  const list = usePagedList<EmailTemplate>('email-templates', '/email/templates');
  const [editing, setEditing] = useState<EmailTemplate | 'new' | null>(null);
  const [deleting, setDeleting] = useState<EmailTemplate | null>(null);
  const del = useMutationToast((id: string) => api.delete(`/email/templates/${id}`), { success: 'Template deleted', invalidate: [['email-templates']], onSuccess: () => setDeleting(null) });
  const columns: Column<EmailTemplate>[] = [
    { key: 'name', header: 'Name', cell: (t) => <span className="font-medium">{t.name}</span> },
    { key: 'subject', header: 'Subject', cell: (t) => <span className="text-sm">{t.subject}</span> },
    { key: 'category', header: 'Category', cell: (t) => <Badge tone="blue">{titleCase(t.category)}</Badge> },
    { key: 'updatedAt', header: 'Updated', cell: (t) => <span className="text-xs text-muted">{formatDateTime(t.updatedAt)}</span> },
    { key: 'a', header: '', cell: (t) => can('campaigns:write') && <Button size="icon" variant="ghost" aria-label="Delete" onClick={(e) => { e.stopPropagation(); setDeleting(t); }}><Trash2 className="h-4 w-4" /></Button> },
  ];
  return (
    <>
      {can('campaigns:write') && <div className="mb-4 flex justify-end"><Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> New template</Button></div>}
      <Card><DataTable columns={columns} rows={list.rows} rowKey={(t) => t._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={can('campaigns:write') ? setEditing : undefined} empty="No email templates yet." /></Card>
      {editing && <TemplateEditor t={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && del.mutate(deleting._id)} danger title="Delete template?" message="Campaigns already created keep their own copy of the content." loading={del.isPending} />
    </>
  );
}

'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ConfirmDialog, PageLoader, StatusBadge } from '@/components/ui';
import { TemplatePreview } from '@/components/whatsapp/template-preview';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { toast } from '@/stores/toast-store';
import { titleCase } from '@/lib/utils';
import type { TemplateDeleteResult, WaTemplate } from '@/types/api';
import { TemplateFormModal } from './template-form-modal';
import { SubmitForReviewButton } from '@/components/whatsapp/submit-for-review-button';

/** Meta can only edit templates in these states. */
const EDITABLE = ['APPROVED', 'REJECTED', 'PAUSED'];

/** WhatsApp templates: create without approval in the app; edit and delete your own (admins: any). */
export function TemplatesTab({ connected }: { connected: boolean }) {
  const can = usePermission();
  const canWrite = can('campaigns:write');
  const q = useQuery({ queryKey: ['wa-templates'], queryFn: () => api.get<WaTemplate[]>('/whatsapp/templates') });
  const [form, setForm] = useState<WaTemplate | 'new' | null>(null);
  const [del, setDel] = useState<WaTemplate | null>(null);
  const sync = useMutationToast(() => api.post<{ synced: number }>('/whatsapp/templates/sync'), { success: (d) => `Synced ${d.synced} template(s)`, invalidate: [['wa-templates']] });
  // Deleting never waits for approval: it always leaves the app, and Meta's copy is removed when the token works.
  const remove = useMutationToast((id: string) => api.delete<TemplateDeleteResult>(`/whatsapp/templates/${id}`), {
    invalidate: [['wa-templates']],
    onSuccess: (d) => {
      setDel(null);
      if (d?.warning) toast.warning('Template deleted', d.warning);
      else toast.success('Template deleted', 'Removed from this app and from WhatsApp.');
    },
  });
  return (
    <>
      {canWrite && <div className="mb-4 flex justify-end gap-2">
        <Button variant="outline" onClick={() => sync.mutate(undefined)} loading={sync.isPending} disabled={!connected}><RefreshCw className="h-4 w-4" /> Sync from Meta</Button>
        <Button onClick={() => setForm('new')}><Plus className="h-4 w-4" /> New template</Button>
      </div>}
      {q.isLoading ? <PageLoader /> : !q.data?.length ? <Card><CardBody className="text-center text-sm text-muted">No templates yet. Create one (ready at once, no approval needed), or press “Sync from Meta” to load the ones you already have.</CardBody></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {q.data.map((t) => {
            const isInstant = t.source === 'instant';
            const editable = isInstant || EDITABLE.includes(t.status.toUpperCase());
            return (
              <Card key={t._id}>
                <CardHeader title={t.name} description={`${t.language} · ${titleCase(t.category.toLowerCase())}${isInstant ? ' · no approval, 24-hour replies' : ''}${t.createdBy ? ` · by ${t.createdBy.fullName}` : ''}`} actions={<>
                  <StatusBadge status={t.status.toLowerCase()} />
                  {t.canEdit && canWrite && <Button variant="ghost" size="icon" disabled={!editable} title={editable ? 'Edit' : 'WhatsApp is still checking this template (the status updates on its own). You can edit it after that.'} onClick={() => setForm(t)} aria-label={`Edit ${t.name}`}><Pencil className="h-4 w-4" /></Button>}
                  {t.canEdit && canWrite && <Button variant="ghost" size="icon" onClick={() => setDel(t)} aria-label={`Delete ${t.name}`}><Trash2 className="h-4 w-4" /></Button>}
                </>} />
                <CardBody><TemplatePreview t={t} />{t.rejectedReason && t.rejectedReason !== 'NONE' && <p className="mt-2 text-xs text-red-600">Meta rejected it: {t.rejectedReason}. Edit it and save to send it again.</p>}<p className="mt-2 text-xs text-muted">{t.bodyVariableCount} variable(s)</p>
                  {isInstant && t.canEdit && canWrite && connected && <div className="mt-3 space-y-1"><SubmitForReviewButton t={t} /><p className="text-xs text-muted">Reaches only people who wrote to you in the last 24 hours until WhatsApp approves it.</p></div>}</CardBody>
              </Card>
            );
          })}
        </div>
      )}
      {form && <TemplateFormModal template={form === 'new' ? undefined : form} connected={connected} onClose={() => setForm(null)} />}
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del._id)} danger title={`Delete template ${del?.name}?`} message={del?.source === 'instant' ? 'This deletes the template. No approval is needed, and messages already sent are not affected.' : `This deletes the ${del?.language ?? ''} version here and from your WhatsApp Business Account. No approval is needed, and messages already sent are not affected.`} loading={remove.isPending} />
    </>
  );
}

'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ConfirmDialog, PageLoader, StatusBadge } from '@/components/ui';
import { TemplatePreview } from '@/components/whatsapp/template-preview';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { titleCase } from '@/lib/utils';
import type { WaTemplate } from '@/types/api';
import { CreateTemplateModal } from './create-template-modal';

export function TemplatesTab({ connected }: { connected: boolean }) {
  const q = useQuery({ queryKey: ['wa-templates'], queryFn: () => api.get<WaTemplate[]>('/whatsapp/templates') });
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState<WaTemplate | null>(null);
  const sync = useMutationToast(() => api.post<{ synced: number }>('/whatsapp/templates/sync'), { success: (d) => `Synced ${d.synced} template(s)`, invalidate: [['wa-templates']] });
  const remove = useMutationToast((name: string) => api.delete(`/whatsapp/templates/${name}`), { success: 'Template deleted', invalidate: [['wa-templates']], onSuccess: () => setDel(null) });
  return (
    <>
      <div className="mb-4 flex justify-end gap-2">
        <Button variant="outline" onClick={() => sync.mutate(undefined)} loading={sync.isPending} disabled={!connected}><RefreshCw className="h-4 w-4" /> Sync from Meta</Button>
        <Button onClick={() => setCreate(true)} disabled={!connected}><Plus className="h-4 w-4" /> New template</Button>
      </div>
      {q.isLoading ? <PageLoader /> : !q.data?.length ? <Card><CardBody className="text-center text-sm text-muted">No templates synced yet.</CardBody></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {q.data.map((t) => (
            <Card key={t._id}>
              <CardHeader title={t.name} description={`${t.language} · ${titleCase(t.category.toLowerCase())}`} actions={<><StatusBadge status={t.status.toLowerCase() === 'approved' ? 'approved' : t.status.toLowerCase()} /><Button variant="ghost" size="icon" onClick={() => setDel(t)} aria-label={`Delete ${t.name}`}><Trash2 className="h-4 w-4" /></Button></>} />
              <CardBody><TemplatePreview t={t} />{t.rejectedReason && t.rejectedReason !== 'NONE' && <p className="mt-2 text-xs text-red-600">Rejected: {t.rejectedReason}</p>}<p className="mt-2 text-xs text-muted">{t.bodyVariableCount} variable(s)</p></CardBody>
            </Card>
          ))}
        </div>
      )}
      {create && <CreateTemplateModal onClose={() => setCreate(false)} />}
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.name)} danger title={`Delete template ${del?.name}?`} message="This deletes it (all languages) from your WhatsApp Business Account." loading={remove.isPending} />
    </>
  );
}

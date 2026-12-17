'use client';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Trash2 } from 'lucide-react';
import { Badge, Button, Field, Input, Modal, Select } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { CustomField } from '@/types/api';

export const CustomFieldsModal = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const fields = useQuery({ queryKey: ['custom-fields'], queryFn: () => api.get<CustomField[]>('/custom-fields'), enabled: open });
  const { register, handleSubmit, reset, watch } = useForm<{ label: string; key: string; type: CustomField['type']; options: string }>({ defaultValues: { type: 'text' } });
  const save = useMutationToast((v: object) => api.put('/custom-fields', v), { success: 'Field saved', invalidate: [['custom-fields']], onSuccess: () => reset({ type: 'text', label: '', key: '', options: '' }) });
  const del = useMutationToast((id: string) => api.delete(`/custom-fields/${id}`), { success: 'Field removed', invalidate: [['custom-fields']] });
  return (
    <Modal open={open} onClose={onClose} title="Custom fields" description="Extra attributes stored on every customer. Usable in imports, segments and message personalization ({{customer.key}})." size="lg">
      <ul className="mb-4 divide-y divide-[var(--border)] rounded-lg border border-default">
        {fields.data?.length ? fields.data.map((f) => (
          <li key={f._id} className="flex items-center justify-between px-3 py-2 text-sm">
            <span><b>{f.label}</b> <code className="text-xs text-muted">{f.key}</code> <Badge>{f.type}</Badge></span>
            <Button size="sm" variant="ghost" onClick={() => del.mutate(f._id)} aria-label={`Delete ${f.label}`}><Trash2 className="h-4 w-4" /></Button>
          </li>
        )) : <li className="px-3 py-4 text-center text-sm text-muted">No custom fields yet.</li>}
      </ul>
      <form className="grid gap-3 sm:grid-cols-4" onSubmit={handleSubmit((v) => save.mutate({ label: v.label, key: v.key || v.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), type: v.type, options: v.options ? v.options.split(',').map((o) => o.trim()).filter(Boolean) : [] }))}>
        <Field label="Label"><Input required {...register('label')} /></Field>
        <Field label="Key" hint="auto from label"><Input pattern="[A-Za-z0-9_]{1,50}" {...register('key')} /></Field>
        <Field label="Type"><Select {...register('type')}>{['text', 'number', 'date', 'boolean', 'select'].map((t) => <option key={t}>{t}</option>)}</Select></Field>
        <div className="flex items-end"><Button type="submit" loading={save.isPending} className="w-full">Add field</Button></div>
        {watch('type') === 'select' && <Field label="Options (comma-separated)" className="sm:col-span-4"><Input {...register('options')} /></Field>}
      </form>
    </Modal>
  );
};

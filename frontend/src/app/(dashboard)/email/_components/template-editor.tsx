'use client';
import { useState } from 'react';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { EmailTemplate } from '@/types/api';

export function TemplateEditor({ t, onClose }: { t: EmailTemplate | null; onClose: () => void }) {
  const [v, setV] = useState({ name: t?.name ?? '', subject: t?.subject ?? '', html: t?.html ?? '<p>Hi {{customer.fullName|there}},</p>\n<p></p>', category: t?.category ?? 'marketing' });
  const save = useMutationToast(() => (t ? api.patch(`/email/templates/${t._id}`, v) : api.post('/email/templates', v)), { success: 'Template saved', invalidate: [['email-templates']], onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title={t ? 'Edit template' : 'New email template'} size="xl" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!v.name || !v.subject || !v.html}>Save</Button></>}>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Field label="Name" required><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
          <Field label="Category"><Select value={v.category} onChange={(e) => setV({ ...v, category: e.target.value as EmailTemplate['category'] })}><option value="marketing">Marketing</option><option value="transactional">Transactional</option><option value="follow_up">Follow-up</option></Select></Field>
          <Field label="Subject" required><Input value={v.subject} onChange={(e) => setV({ ...v, subject: e.target.value })} /></Field>
          <Field label="HTML body" hint="Variables: {{customer.fullName}}, {{customer.companyName}}, {{customer.city}}, {{unsubscribeUrl}}. Use | for a fallback value." required><Textarea rows={12} className="font-mono text-xs" value={v.html} onChange={(e) => setV({ ...v, html: e.target.value })} /></Field>
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium">Preview</p>
          <iframe title="Email preview" sandbox="" className="h-[440px] w-full rounded-lg border border-default bg-white" srcDoc={v.html} />
        </div>
      </div>
    </Modal>
  );
}

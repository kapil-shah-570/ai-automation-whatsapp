'use client';
import { useState } from 'react';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { EmailComposer } from '@/components/compose/email-composer';
import { draftFrom, emailContent, emailHasBody, emptyEmail, type EmailDraft } from '@/components/compose/compose-api';
import type { EmailTemplate } from '@/types/api';

/**
 * Create or edit an email template with the formatting editor and live preview. Templates made in HTML before the
 * editor keep their HTML (and can be moved to the editor with one click); nothing changes until you save.
 */
export function TemplateEditor({ t, onClose }: { t: EmailTemplate | null; onClose: () => void }) {
  const [meta, setMeta] = useState({ name: t?.name ?? '', category: t?.category ?? 'marketing' as EmailTemplate['category'] });
  const [draft, setDraft] = useState<EmailDraft>(() => (t ? draftFrom(t) : emptyEmail()));
  const save = useMutationToast(() => {
    const body = { ...meta, ...emailContent(draft) };
    return t ? api.patch(`/email/templates/${t._id}`, body) : api.post('/email/templates', body);
  }, { success: 'Template saved', invalidate: [['email-templates']], onSuccess: onClose });
  const ready = !!meta.name.trim() && !!draft.subject.trim() && emailHasBody(draft);
  return (
    <Modal open onClose={onClose} title={t ? 'Edit email template' : 'New email template'} size="xl"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!ready}>Save template</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Template name" required><Input value={meta.name} maxLength={120} onChange={(e) => setMeta({ ...meta, name: e.target.value })} placeholder="Spring offer" /></Field>
          <Field label="Category" hint="Marketing emails get an Unsubscribe link in the footer.">
            <Select value={meta.category} onChange={(e) => setMeta({ ...meta, category: e.target.value as EmailTemplate['category'] })}><option value="marketing">Marketing</option><option value="transactional">Transactional</option><option value="follow_up">Follow-up</option></Select>
          </Field>
        </div>
        <EmailComposer value={draft} onChange={setDraft} layout="side" startFrom="designs" purpose={meta.category === 'marketing' ? 'marketing' : 'service'}
          onPicked={(p) => setMeta((m) => ({ name: m.name || p.name, category: p.category }))} />
      </div>
    </Modal>
  );
}

'use client';
import { useState } from 'react';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { TEMPLATE_LANGUAGES } from '../_lib/template-languages';

export function CreateTemplateModal({ onClose }: { onClose: () => void }) {
  const [v, setV] = useState({ name: '', language: 'en_US', category: 'UTILITY', headerText: '', bodyText: '', footerText: '', examples: '' });
  const vars = new Set(v.bodyText.match(/\{\{\d+\}\}/g) ?? []).size;
  const save = useMutationToast(() => api.post('/whatsapp/templates', {
    name: v.name, language: v.language, category: v.category, bodyText: v.bodyText, headerText: v.headerText || undefined, footerText: v.footerText || undefined,
    examples: v.examples ? v.examples.split('|').map((x) => x.trim()) : undefined,
  }), { success: 'Template submitted for Meta review', invalidate: [['wa-templates']], onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title="New WhatsApp template" description="Templates are reviewed by Meta before they can be used." size="lg" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!v.name || !v.bodyText}>Submit for review</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Name" hint="lowercase_with_underscores"><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} /></Field>
        <Field label="Language"><Select value={v.language} onChange={(e) => setV({ ...v, language: e.target.value })}>{TEMPLATE_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</Select></Field>
        <Field label="Category"><Select value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })}><option value="UTILITY">Updates (order, account)</option><option value="MARKETING">Marketing (offers)</option><option value="AUTHENTICATION">Login codes</option></Select></Field>
        <Field label="Header (optional)" className="sm:col-span-3"><Input maxLength={60} value={v.headerText} onChange={(e) => setV({ ...v, headerText: e.target.value })} /></Field>
        <Field label="Body" hint="Use {{1}}, {{2}} for variables" className="sm:col-span-3"><Textarea rows={4} maxLength={1024} value={v.bodyText} onChange={(e) => setV({ ...v, bodyText: e.target.value })} /></Field>
        {vars > 0 && <Field label={`Example values for ${vars} variable(s)`} hint="Separate with |" className="sm:col-span-3"><Input value={v.examples} onChange={(e) => setV({ ...v, examples: e.target.value })} /></Field>}
        <Field label="Footer (optional)" className="sm:col-span-3"><Input maxLength={60} value={v.footerText} onChange={(e) => setV({ ...v, footerText: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

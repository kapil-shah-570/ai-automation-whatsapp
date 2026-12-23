'use client';
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { WaTemplate } from '@/types/api';
import { TEMPLATE_LANGUAGES } from '../_lib/template-languages';
import { EMPTY_TEMPLATE, buttonsOf, fieldsFromTemplate } from '../_lib/template-fields';
import { TemplateModePicker, type TemplateMode } from './template-mode-picker';
import { FormatEditor } from '@/components/compose/format-editor';
import { TemplatePreview } from '@/components/whatsapp/template-preview';

/** Create a WhatsApp template, or edit one (name and language stay the same). Instant templates need no approval at all. */
export function TemplateFormModal({ template, onClose, connected }: { template?: WaTemplate; onClose: () => void; connected: boolean }) {
  const editing = !!template;
  const [v, setV] = useState(() => (template ? fieldsFromTemplate(template) : EMPTY_TEMPLATE));
  const [newMode, setMode] = useState<TemplateMode>('instant');
  const [buttons, setButtons] = useState<{ type: 'QUICK_REPLY' | 'URL'; text: string; url?: string }[]>(() => (template ? buttonsOf(template) : []));
  const setButton = (i: number, b: Partial<(typeof buttons)[number]>) => setButtons(buttons.map((x, j) => (j === i ? { ...x, ...b } : x)));
  const cleanButtons = buttons.filter((b) => b.text.trim() && (b.type === 'QUICK_REPLY' || /^https:\/\/\S+$/.test(b.url ?? '')))
    .map((b) => ({ type: b.type, text: b.text.trim().slice(0, 25), ...(b.type === 'URL' ? { url: b.url!.trim() } : {}) }))
    .sort((x, y) => (x.type === y.type ? 0 : x.type === 'URL' ? -1 : 1)); // WhatsApp wants buttons of one kind together
  const mode: TemplateMode = template ? (template.source === 'instant' ? 'instant' : 'meta') : newMode;
  const instant = mode === 'instant';
  const vars = new Set(v.bodyText.match(/\{\{\d+\}\}/g) ?? []).size;
  const content = {
    bodyText: v.bodyText, headerText: v.headerText || undefined, footerText: v.footerText || undefined,
    examples: v.examples ? v.examples.split('|').map((x) => x.trim()).filter(Boolean) : undefined,
    buttons: cleanButtons.length ? cleanButtons : undefined,
  };
  const save = useMutationToast(
    () => (template
      ? api.patch(`/whatsapp/templates/${template._id}`, { ...content, category: v.category, buttons: cleanButtons })
      : api.post('/whatsapp/templates', { ...content, mode, name: v.name, language: v.language, category: v.category })),
    {
      success: instant ? (editing ? 'Saved. The change is live now.' : 'Template ready. You can use it now, no approval needed.')
        : editing ? 'Saved. WhatsApp checks the change, usually within minutes; the status updates on its own.' : 'Sent to WhatsApp for review, usually within minutes. The status updates on its own.',
      invalidate: [['wa-templates']], onSuccess: onClose,
    },
  );
  const approved = !instant && template?.status.toUpperCase() === 'APPROVED';
  return (
    <Modal open onClose={onClose} size="lg" title={editing ? `Edit ${template.name}` : 'New WhatsApp template'}
      description={instant ? 'No approval needed: it is ready the moment you save it.' : editing ? 'WhatsApp checks every change. Approved templates can be edited once a day and 10 times a month.' : 'Choose how this template will be used.'}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!v.name || !v.bodyText}>{editing ? 'Save changes' : instant ? 'Save, ready now' : 'Send for review'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        {!editing && <div className="sm:col-span-3"><TemplateModePicker value={newMode} onChange={setMode} metaAvailable={connected} /></div>}
        <Field label="Name" hint={editing ? 'Cannot be changed' : 'lowercase_with_underscores'}><Input value={v.name} disabled={editing} onChange={(e) => setV({ ...v, name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} /></Field>
        <Field label="Language" hint={editing ? 'Cannot be changed' : undefined}><Select value={v.language} disabled={editing} onChange={(e) => setV({ ...v, language: e.target.value })}>{TEMPLATE_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}{!TEMPLATE_LANGUAGES.some((l) => l.code === v.language) && <option value={v.language}>{v.language}</option>}</Select></Field>
        <Field label="Category" hint={approved ? 'Cannot be changed once approved' : undefined}><Select value={v.category} disabled={approved} onChange={(e) => setV({ ...v, category: e.target.value })}><option value="UTILITY">Updates (order, account)</option><option value="MARKETING">Marketing (offers)</option><option value="AUTHENTICATION">Login codes</option></Select></Field>
        <Field label="Header (optional)" className="sm:col-span-3"><Input maxLength={60} value={v.headerText} onChange={(e) => setV({ ...v, headerText: e.target.value })} /></Field>
        <Field label="Body" hint={`${instant ? 'Use {{1}}, {{2}} for parts you fill in when sending (for example the customer\'s name).' : 'Use {{1}}, {{2}} for variables.'} Use the toolbar: bold for offers, prices and dates, italic, lists and quotes. Links as https://… become tappable.`} className="sm:col-span-3">
          <FormatEditor kind="wa-template" rows={6} maxLength={1024} value={v.bodyText} onChange={(bodyText) => setV({ ...v, bodyText })} placeholders={[{ label: `Variable {{${vars + 1}}}`, value: `{{${vars + 1}}}` }]} />
        </Field>
        {vars > 0 && !instant && <Field label={`Example values for ${vars} variable(s)`} hint="WhatsApp's reviewers see these. Separate with |" className="sm:col-span-3"><Input value={v.examples} onChange={(e) => setV({ ...v, examples: e.target.value })} /></Field>}
        <Field label="Footer (optional)" className="sm:col-span-3"><Input maxLength={60} value={v.footerText} onChange={(e) => setV({ ...v, footerText: e.target.value })} /></Field>
        <div className="space-y-2 sm:col-span-3">
          <p className="text-sm font-medium">Buttons (optional)</p>
          <p className="text-xs text-muted">Quick replies like “Contact us” or “Not interested”, and a link button like “Learn more”, “Book now” or “Get started”.{instant ? ' Instant templates show up to 3 quick replies as buttons; link buttons are added as tappable links.' : ''}</p>
          {buttons.map((b, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <Select className="w-40" value={b.type} onChange={(e) => setButton(i, { type: e.target.value as 'URL' | 'QUICK_REPLY' })}><option value="QUICK_REPLY">Quick reply</option><option value="URL">Link button</option></Select>
              <Input className="w-44" maxLength={25} placeholder={b.type === 'URL' ? 'Learn more' : 'Contact us'} value={b.text} onChange={(e) => setButton(i, { text: e.target.value })} />
              {b.type === 'URL' && <Input className="min-w-48 flex-1" placeholder="https://…" value={b.url ?? ''} onChange={(e) => setButton(i, { url: e.target.value })} />}
              <Button size="icon" variant="ghost" aria-label="Remove button" onClick={() => setButtons(buttons.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
            </div>
          ))}
          {buttons.length < 3 && <Button size="sm" variant="outline" onClick={() => setButtons([...buttons, { type: buttons.some((x) => x.type === 'URL') ? 'QUICK_REPLY' : 'URL', text: '' }])}><Plus className="h-4 w-4" /> Add button</Button>}
        </div>
        {v.bodyText.trim() && (
          <div className="sm:col-span-3">
            <p className="mb-1.5 text-sm font-medium">Preview</p>
            <div className="rounded-lg bg-[#efeae2] p-3 dark:bg-[#0b141a]">
              <TemplatePreview t={{ components: [{ type: 'HEADER', text: v.headerText }, { type: 'BODY', text: v.bodyText }, { type: 'FOOTER', text: v.footerText }, { type: 'BUTTONS', buttons: cleanButtons }] }} />
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

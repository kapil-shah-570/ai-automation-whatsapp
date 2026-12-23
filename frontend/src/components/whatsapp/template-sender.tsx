'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Field, Input, Select } from '@/components/ui';
import { TemplatePreview } from './template-preview';
import { api } from '@/lib/api-client';
import { templateRequirements } from '@/lib/wa-template-requirements';
import type { WaTemplate } from '@/types/api';

export interface TemplateMessage { type: 'template'; template: { name: string; language: string; components?: unknown[] } }

/** Picks a usable template (approved by WhatsApp, or instant) and collects its body variables (supports {{customer.*}} placeholders). */
export const TemplateSender = ({ onSend, sending, submitLabel = 'Send template' }: { onSend: (m: TemplateMessage, t: WaTemplate) => void; sending?: boolean; submitLabel?: string }) => {
  const q = useQuery({ queryKey: ['wa-templates', 'usable'], queryFn: () => api.get<WaTemplate[]>('/whatsapp/templates?usable=true') });
  const [id, setId] = useState('');
  const [params, setParams] = useState<string[]>([]);
  const [mediaUrl, setMediaUrl] = useState('');
  const t = q.data?.find((x) => x._id === id);
  const req = t ? templateRequirements(t) : null;
  const mediaOk = !req?.headerMedia || /^https:\/\/\S+$/.test(mediaUrl.trim());
  const build = (tpl: WaTemplate): TemplateMessage => {
    const components: unknown[] = [];
    if (req?.headerMedia) components.push({ type: 'header', parameters: [{ type: req.headerMedia, [req.headerMedia]: { link: mediaUrl.trim() } }] });
    if (params.length) components.push({ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) });
    return { type: 'template', template: { name: tpl.name, language: tpl.language, components: components.length ? components : undefined } };
  };
  return (
    <div className="space-y-3">
      <Field label="Template" hint={t?.source === 'instant' ? 'Instant template: reaches people who messaged you in the last 24 hours. For everyone else use a template approved by WhatsApp.' : undefined}>
        <Select value={id} onChange={(e) => { setId(e.target.value); const nt = q.data?.find((x) => x._id === e.target.value); setParams(Array(nt?.bodyVariableCount ?? 0).fill('')); }}>
          <option value="">{q.data?.length ? 'Select a template…' : 'No templates yet (create one on the WhatsApp page)'}</option>
          {([['Approved by WhatsApp: reach anyone', false], ['Instant (no approval): only people who wrote in the last 24 hours', true]] as const).map(([label, instant]) => {
            const group = q.data?.filter((x) => (x.source === 'instant') === instant) ?? [];
            return group.length ? (
              <optgroup key={label} label={label}>
                {group.map((x) => { const r = templateRequirements(x); return <option key={x._id} value={x._id} disabled={!!r.unsupported}>{x.name} ({x.language}){x.category === 'MARKETING' ? ' · promotion' : ''}{r.headerMedia ? ` · needs ${r.headerMedia}` : ''}{r.unsupported ? ' · not supported' : ''}</option>; })}
              </optgroup>
            ) : null;
          })}
        </Select>
      </Field>
      {t && <TemplatePreview t={t} />}
      {req?.headerMedia && (
        <Field label={`Link to the ${req.headerMedia} shown at the top`} hint={`A public https:// link to your ${req.headerMedia === 'image' ? 'JPG or PNG image' : req.headerMedia === 'video' ? 'MP4 video' : 'PDF file'} (for example from your website or Google Drive "anyone with the link").`} required>
          <Input type="url" placeholder="https://…" value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} />
        </Field>
      )}
      {params.map((p, i) => (
        <Field key={i} label={`Variable {{${i + 1}}}`} hint="Text or a placeholder like {{customer.firstName}}">
          <Input value={p} onChange={(e) => setParams(params.map((x, j) => (j === i ? e.target.value : x)))} />
        </Field>
      ))}
      <Button disabled={!t || !!req?.unsupported || !mediaOk || params.some((p) => !p.trim())} loading={sending} onClick={() => t && onSend(build(t), t)}>{submitLabel}</Button>
    </div>
  );
};

'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RuleBuilder } from '@/components/shared/rule-builder';
import { TemplateSender } from '@/components/whatsapp/template-sender';
import { Badge, Card, CardBody, CardHeader, Checkbox, Field, Input, Select, Textarea } from '@/components/ui';
import { api } from '@/lib/api-client';
import { formatNumber, sendDuration } from '@/lib/utils';
import type { Campaign, CampaignAudience, EmailTemplate, RuleSet, Segment } from '@/types/api';

export interface CampaignDraft {
  name: string; description: string; channel: 'whatsapp' | 'email'; audience: CampaignAudience; purpose: 'marketing' | 'service';
  respectQuietHours: boolean; throttlePerMinute: number;
  email: { subject: string; html: string; templateId: string }; whatsapp: unknown;
}

export const draftFromCampaign = (c?: Campaign): CampaignDraft => ({
  name: c?.name ?? '', description: c?.description ?? '', channel: c?.channel ?? 'email',
  audience: c?.audience ?? { type: 'segment', segmentId: '' }, purpose: c?.purpose ?? 'marketing',
  respectQuietHours: c?.respectQuietHours ?? true, throttlePerMinute: c?.throttlePerMinute ?? 60,
  email: { subject: c?.content.email?.subject ?? '', html: c?.content.email?.html ?? '', templateId: c?.content.email?.templateId ?? '' },
  whatsapp: c?.content.whatsapp ?? null,
});

export const draftToBody = (d: CampaignDraft) => ({
  name: d.name, description: d.description || undefined, channel: d.channel, audience: d.audience, purpose: d.purpose,
  respectQuietHours: d.respectQuietHours, throttlePerMinute: d.throttlePerMinute,
  content: d.channel === 'email' ? { email: { subject: d.email.subject || undefined, html: d.email.html || undefined, templateId: d.email.templateId || undefined } } : { whatsapp: d.whatsapp ?? undefined },
});

export function CampaignForm({ value, onChange, lockChannel }: { value: CampaignDraft; onChange: (d: CampaignDraft) => void; lockChannel?: boolean }) {
  const set = (p: Partial<CampaignDraft>) => onChange({ ...value, ...p });
  const segments = useQuery({ queryKey: ['segments', 'all'], queryFn: () => api.list<Segment>('/segments?limit=100') });
  const templates = useQuery({ queryKey: ['email-templates', 'all'], queryFn: () => api.list<EmailTemplate>('/email/templates?limit=100'), enabled: value.channel === 'email' });
  const [debouncedAudience, setDebounced] = useState(value.audience);
  useEffect(() => { const t = setTimeout(() => setDebounced(value.audience), 400); return () => clearTimeout(t); }, [value.audience]);
  const audienceReady = debouncedAudience.type === 'segment' ? !!debouncedAudience.segmentId : debouncedAudience.type === 'rules' ? debouncedAudience.rules.conditions.length > 0 : debouncedAudience.type === 'all' || debouncedAudience.customerIds.length > 0;
  const estimate = useQuery({ queryKey: ['campaign-estimate', value.channel, debouncedAudience], queryFn: () => api.post<{ total: number; reachable: number; optedIn: number }>('/campaigns/estimate', { channel: value.channel, audience: debouncedAudience }), enabled: audienceReady, retry: false });
  const wa = value.whatsapp as { template?: { name: string; components?: { parameters: { text: string }[] }[] } } | null;

  return (
    <div className="space-y-6">
      <Card><CardHeader title="1. Basics" /><CardBody className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" required><Input value={value.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Channel"><Select value={value.channel} disabled={lockChannel} onChange={(e) => set({ channel: e.target.value as CampaignDraft['channel'] })}><option value="email">Email</option><option value="whatsapp">WhatsApp</option></Select></Field>
        <Field label="Description" className="sm:col-span-2"><Input value={value.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="Purpose" hint="Marketing requires opt-in consent and counts toward the weekly frequency limit."><Select value={value.purpose} onChange={(e) => set({ purpose: e.target.value as CampaignDraft['purpose'] })}><option value="marketing">Marketing / promotional</option><option value="service">Service / transactional</option></Select></Field>
        <Field label="Max sends per minute" hint={estimate.data?.reachable ? `≈ ${sendDuration(estimate.data.reachable, value.throttlePerMinute)} for ${formatNumber(estimate.data.reachable)} contacts` : '60/min ≈ 86,000 per day'}><Input type="number" min={1} max={1000} value={value.throttlePerMinute} onChange={(e) => set({ throttlePerMinute: Number(e.target.value) || 60 })} /></Field>
        <Checkbox label="Respect quiet hours (org settings): deliveries pause and resume after the quiet period" checked={value.respectQuietHours} onChange={(e) => set({ respectQuietHours: e.target.checked })} />
      </CardBody></Card>

      <Card><CardHeader title="2. Audience" actions={estimate.data && <div className="flex gap-2"><Badge>{formatNumber(estimate.data.total)} matched</Badge><Badge tone="blue">{formatNumber(estimate.data.reachable)} reachable</Badge><Badge tone="green">{formatNumber(estimate.data.optedIn)} opted in</Badge></div>} /><CardBody className="space-y-4">
        <Select className="w-56" aria-label="Audience type" value={value.audience.type} onChange={(e) => set({ audience: e.target.value === 'all' ? { type: 'all' } : e.target.value === 'segment' ? { type: 'segment', segmentId: '' } : { type: 'rules', rules: { match: 'all', conditions: [{ field: 'tags', operator: 'in', value: [] }] } } })}>
          <option value="all">All contacts</option><option value="segment">Saved segment</option><option value="rules">Custom rules</option>
        </Select>
        {value.audience.type === 'segment' && (
          <Select aria-label="Segment" value={value.audience.segmentId} onChange={(e) => set({ audience: { type: 'segment', segmentId: e.target.value } })}>
            <option value="">Select a segment…</option>{segments.data?.data.map((s) => <option key={s._id} value={s._id}>{s.name} ({formatNumber(s.cachedCount)})</option>)}
          </Select>
        )}
        {value.audience.type === 'rules' && <RuleBuilder value={value.audience.rules} onChange={(rules: RuleSet) => set({ audience: { type: 'rules', rules } })} />}
        {value.audience.type === 'customers' && <p className="text-sm text-muted">{value.audience.customerIds.length} selected customer(s)</p>}
        {value.purpose === 'marketing' && estimate.data && estimate.data.optedIn < estimate.data.reachable && <p className="text-xs text-amber-700 dark:text-amber-400">{formatNumber(estimate.data.reachable - estimate.data.optedIn)} reachable customer(s) have not opted in. They will be skipped and logged as blocked.</p>}
      </CardBody></Card>

      <Card><CardHeader title="3. Content" /><CardBody className="space-y-4">
        {value.channel === 'email' ? (
          <>
            <Field label="Start from template"><Select value={value.email.templateId} onChange={(e) => { const t = templates.data?.data.find((x) => x._id === e.target.value); set({ email: { templateId: e.target.value, subject: t?.subject ?? value.email.subject, html: t?.html ?? value.email.html } }); }}>
              <option value="">None</option>{templates.data?.data.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </Select></Field>
            <Field label="Subject" required><Input value={value.email.subject} onChange={(e) => set({ email: { ...value.email, subject: e.target.value } })} /></Field>
            <div className="grid gap-4 lg:grid-cols-2">
              <Field label="HTML body" hint="Supports {{customer.fullName|there}}. Marketing emails get an unsubscribe footer automatically." required><Textarea rows={12} className="font-mono text-xs" value={value.email.html} onChange={(e) => set({ email: { ...value.email, html: e.target.value } })} /></Field>
              <iframe title="Preview" sandbox="" className="h-[320px] w-full rounded-lg border border-default bg-white" srcDoc={value.email.html} />
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">WhatsApp campaigns must use an approved message template, because most recipients are outside the 24-hour service window. Use {'{{customer.fullName}}'} in variables to personalize them.</p>
            {wa?.template && <p className="text-sm">Selected: <b>{wa.template.name}</b> {wa.template.components?.[0]?.parameters.map((p) => p.text).join(', ')}</p>}
            <TemplateSender submitLabel={wa?.template ? 'Replace template' : 'Use this template'} onSend={(m) => set({ whatsapp: m })} />
          </>
        )}
      </CardBody></Card>
    </div>
  );
}

export const draftValid = (d: CampaignDraft) =>
  !!d.name.trim() && (d.audience.type === 'segment' ? !!d.audience.segmentId : d.audience.type === 'rules' ? d.audience.rules.conditions.length > 0 : d.audience.type === 'all' || d.audience.customerIds.length > 0) &&
  (d.channel === 'email' ? !!(d.email.templateId || (d.email.subject && d.email.html)) : !!d.whatsapp);

export const SubmitRow = ({ children }: { children: React.ReactNode }) => <div className="sticky bottom-0 -mx-1 flex justify-end gap-2 border-t border-default bg-surface px-1 py-3">{children}</div>;

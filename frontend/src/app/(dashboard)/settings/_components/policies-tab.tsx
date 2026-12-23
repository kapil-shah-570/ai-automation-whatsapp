'use client';
import { Card, CardBody, CardHeader, Field, Input, Select, Switch, PageLoader } from '@/components/ui';
import type { OrgSettings } from '@/types/api';
import { useOrg, useSaveOrg } from '../_lib/utils';

export function PoliciesTab() {
  const org = useOrg();
  const save = useSaveOrg();
  const s = org.data?.settings;
  if (!s) return <PageLoader />;
  const approvalLabels: Record<keyof OrgSettings['approvals'], string> = {
    bulkWhatsapp: 'Bulk WhatsApp campaigns (off: sent as soon as you press Send)', bulkEmail: 'Bulk email campaigns (off: sent as soon as you press Send)', socialPublish: 'Social media publication',
    aiPublicContent: 'AI-generated public content (social posts, ads, blog)', promotionalOffers: 'Promotional offers', sensitiveResponses: 'Sensitive customer responses',
    messageTemplates: 'AI WhatsApp & email templates (off: ready to use as soon as they are generated)',
  };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Approval policies" description="Actions that require human approval before they run." />
        <CardBody className="space-y-3">
          {(Object.keys(approvalLabels) as (keyof OrgSettings['approvals'])[]).map((k) => (
            <Switch key={k} label={approvalLabels[k]} checked={s.approvals[k]} onChange={(v) => save.mutate({ settings: { approvals: { [k]: v } } })} />
          ))}
        </CardBody>
      </Card>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Messaging limits" description="Frequency caps and quiet hours (organization timezone)." />
          <CardBody className="grid gap-4 sm:grid-cols-3">
            <Field label="Max msgs / customer / week"><Input type="number" min={0} defaultValue={s.messaging.maxMessagesPerCustomerPerWeek} onBlur={(e) => save.mutate({ settings: { messaging: { maxMessagesPerCustomerPerWeek: Number(e.target.value) } } })} /></Field>
            <Field label="Quiet hours start"><Select defaultValue={s.messaging.quietHoursStart} onChange={(e) => save.mutate({ settings: { messaging: { quietHoursStart: Number(e.target.value) } } })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}</Select></Field>
            <Field label="Quiet hours end"><Select defaultValue={s.messaging.quietHoursEnd} onChange={(e) => save.mutate({ settings: { messaging: { quietHoursEnd: Number(e.target.value) } } })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}</Select></Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="AI support agent" />
          <CardBody className="space-y-4">
            <Switch label="Auto-reply to customers" description="When off, AI drafts replies for agents to review." checked={s.ai.autoReplyEnabled} onChange={(v) => save.mutate({ settings: { ai: { autoReplyEnabled: v } } })} />
            <Field label={`Minimum confidence to auto-send: ${Math.round(s.ai.confidenceThreshold * 100)}%`}>
              <input type="range" min={0.3} max={0.99} step={0.01} defaultValue={s.ai.confidenceThreshold} className="w-full accent-brand-600" onMouseUp={(e) => save.mutate({ settings: { ai: { confidenceThreshold: Number((e.target as HTMLInputElement).value) } } })} onKeyUp={(e) => save.mutate({ settings: { ai: { confidenceThreshold: Number((e.target as HTMLInputElement).value) } } })} />
            </Field>
            <Field label="Escalation keywords" hint="Comma-separated; messages containing these go to a human."><Input key={s.ai.escalationKeywords.join(',')} defaultValue={s.ai.escalationKeywords.join(', ')} onBlur={(e) => save.mutate({ settings: { ai: { escalationKeywords: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) } } })} /></Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Automation" description="Where workflow “Call webhook” steps may send data. n8n integrations are always allowed." />
          <CardBody>
            <Field label="Allowed webhook hosts" hint="Comma-separated host names, e.g. hooks.example.com. Private/internal addresses are always blocked.">
              <Input key={(s.automation?.allowedWebhookHosts ?? []).join(',')} defaultValue={(s.automation?.allowedWebhookHosts ?? []).join(', ')} placeholder="hooks.example.com, api.partner.com" onBlur={(e) => save.mutate({ settings: { automation: { allowedWebhookHosts: e.target.value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) } } })} />
            </Field>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

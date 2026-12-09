'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { PageHeader } from '@/components/shared/page-header';
import { Button, Card, CardBody, CardHeader, Field, Input, Select, Switch, Tabs, Textarea, PageLoader } from '@/components/ui';
import { FailedJobsPanel } from '@/components/shared/failed-jobs-panel';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { loadSession } from '@/lib/auth';
import { usePermission } from '@/lib/permissions';
import { useAuthStore } from '@/stores/auth-store';
import type { OrgSettings, User } from '@/types/api';

interface Org { _id: string; name: string; settings: OrgSettings }

export default function SettingsPage() {
  const can = usePermission();
  const tabs = [
    { key: 'profile', label: 'Profile' },
    ...(can('settings:manage') ? [{ key: 'org', label: 'Organization' }, { key: 'brand', label: 'Brand & AI context' }, { key: 'policies', label: 'Policies' }, { key: 'jobs', label: 'Background jobs' }] : []),
  ];
  const [tab, setTab] = useState('profile');
  return (
    <>
      <PageHeader title="Settings" description="Your profile and organization configuration." />
      <Tabs items={tabs} value={tab} onChange={setTab} className="mb-6" />
      {tab === 'profile' && <ProfileTab />}
      {tab === 'org' && <OrgTab />}
      {tab === 'brand' && <BrandTab />}
      {tab === 'policies' && <PoliciesTab />}
      {tab === 'jobs' && <FailedJobsPanel />}
    </>
  );
}

function ProfileTab() {
  const me = useAuthStore((s) => s.me);
  const { register, handleSubmit } = useForm({ values: { fullName: me?.user.fullName ?? '', phone: me?.user.phone ?? '', jobTitle: me?.user.jobTitle ?? '' } });
  const save = useMutationToast((v: Record<string, unknown>) => api.patch<User>('/users/me', v), { success: 'Profile saved', onSuccess: () => loadSession() });
  const pw = useForm<{ currentPassword: string; newPassword: string }>();
  const changePw = useMutationToast((v: { currentPassword: string; newPassword: string }) => api.post('/auth/change-password', v), {
    success: 'Password changed. Please sign in again.',
    onSuccess: () => { useAuthStore.getState().clear(); },
  });
  const prefs = me?.user.notificationPreferences;
  const resend = useMutationToast(() => api.post('/auth/resend-verification'), { success: 'Verification email requested' });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Profile" description={me?.user.email} actions={!me?.user.emailVerified && <Button size="sm" variant="outline" onClick={() => resend.mutate(undefined)}>Verify email</Button>} />
        <CardBody>
          <form className="space-y-4" onSubmit={handleSubmit((v) => save.mutate(v))}>
            <Field label="Full name"><Input {...register('fullName')} /></Field>
            <Field label="Phone"><Input {...register('phone')} /></Field>
            <Field label="Job title"><Input {...register('jobTitle')} /></Field>
            <Button type="submit" loading={save.isPending}>Save profile</Button>
          </form>
        </CardBody>
      </Card>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Notification preferences" />
          <CardBody className="space-y-3">
            <Switch label="In-app notifications" checked={prefs?.inApp ?? true} onChange={(v) => save.mutate({ notificationPreferences: { inApp: v } })} />
            <Switch label="Email notifications" checked={prefs?.email ?? true} onChange={(v) => save.mutate({ notificationPreferences: { email: v } })} />
            <hr className="border-default" />
            {['approvals', 'campaigns', 'failures', 'integrations', 'conversations', 'system'].map((c) => (
              <Switch key={c} label={c[0].toUpperCase() + c.slice(1)} checked={prefs?.categories?.[c] ?? true} onChange={(v) => save.mutate({ notificationPreferences: { categories: { [c]: v } } })} />
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Change password" />
          <CardBody>
            <form className="space-y-4" onSubmit={pw.handleSubmit((v) => changePw.mutate(v))}>
              <Field label="Current password"><Input type="password" autoComplete="current-password" {...pw.register('currentPassword', { required: true })} /></Field>
              <Field label="New password" hint="10+ chars, upper & lower case, number"><Input type="password" autoComplete="new-password" {...pw.register('newPassword', { required: true })} /></Field>
              <Button type="submit" loading={changePw.isPending}>Change password</Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

const useOrg = () => useQuery({ queryKey: ['organization'], queryFn: () => api.get<Org>('/organizations/current') });
const useSaveOrg = () => useMutationToast((v: Record<string, unknown>) => api.patch<Org>('/organizations/current', v), { success: 'Settings saved', invalidate: [['organization']], onSuccess: () => loadSession() });

function OrgTab() {
  const org = useOrg();
  const save = useSaveOrg();
  const { register, handleSubmit } = useForm({ values: org.data ? { name: org.data.name, timezone: org.data.settings.timezone, defaultCountry: org.data.settings.defaultCountry, defaultLanguage: org.data.settings.defaultLanguage } : undefined });
  if (!org.data) return <PageLoader />;
  return (
    <Card className="max-w-2xl">
      <CardHeader title="Organization" />
      <CardBody>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((v) => save.mutate({ name: v.name, settings: { timezone: v.timezone, defaultCountry: v.defaultCountry.toUpperCase(), defaultLanguage: v.defaultLanguage } }))}>
          <Field label="Name" className="sm:col-span-2"><Input {...register('name')} /></Field>
          <Field label="Timezone" hint="IANA name, e.g. Asia/Kathmandu"><Input {...register('timezone')} /></Field>
          <Field label="Default country" hint="ISO code used to normalize phone numbers"><Input maxLength={2} {...register('defaultCountry')} /></Field>
          <Field label="Default language"><Input {...register('defaultLanguage')} /></Field>
          <div className="sm:col-span-2"><Button type="submit" loading={save.isPending}>Save</Button></div>
        </form>
      </CardBody>
    </Card>
  );
}

function BrandTab() {
  const org = useOrg();
  const save = useSaveOrg();
  const { register, handleSubmit } = useForm({ values: org.data?.settings.brand });
  if (!org.data) return <PageLoader />;
  return (
    <Card className="max-w-3xl">
      <CardHeader title="Brand & AI context" description="The AI marketing and support agents use this. Only include facts you approve: the AI will not invent offers or prices." />
      <CardBody>
        <form className="space-y-4" onSubmit={handleSubmit((brand) => save.mutate({ settings: { brand } }))}>
          <Field label="Company description"><Textarea rows={4} {...register('description')} /></Field>
          <Field label="Brand voice" hint="e.g. warm, concise, professional"><Input {...register('voice')} /></Field>
          <Field label="Target audience"><Textarea rows={2} {...register('targetAudience')} /></Field>
          <Field label="Marketing objectives"><Textarea rows={2} {...register('objectives')} /></Field>
          <Field label="Website"><Input {...register('website')} /></Field>
          <Field label="Competitor information (supplied by you)"><Textarea rows={3} {...register('competitors')} /></Field>
          <Button type="submit" loading={save.isPending}>Save</Button>
        </form>
      </CardBody>
    </Card>
  );
}

function PoliciesTab() {
  const org = useOrg();
  const save = useSaveOrg();
  const s = org.data?.settings;
  if (!s) return <PageLoader />;
  const approvalLabels: Record<keyof OrgSettings['approvals'], string> = {
    bulkWhatsapp: 'Bulk WhatsApp campaigns', bulkEmail: 'Bulk email campaigns', socialPublish: 'Social media publication',
    aiPublicContent: 'AI-generated public content', promotionalOffers: 'Promotional offers', sensitiveResponses: 'Sensitive customer responses',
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
      </div>
    </div>
  );
}

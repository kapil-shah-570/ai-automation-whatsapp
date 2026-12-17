'use client';
import { useForm } from 'react-hook-form';
import { Button, Card, CardBody, CardHeader, Field, Input, Switch } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { loadSession } from '@/lib/auth';
import { useAuthStore } from '@/stores/auth-store';
import type { User } from '@/types/api';

export function ProfileTab() {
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

'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Copy, KeyRound, LogOut, Mail, Power, Wand2 } from 'lucide-react';
import { Button, Card, ConfirmDialog, Field, Input, PasswordInput, Select } from '@/components/ui';
import { HandOver } from '@/features/admin/components/hand-over';
import { useAdminOverview, useRoles } from '@/features/admin/lib/hooks';
import type { AccountDetail } from '@/features/admin/lib/types';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatDateTime, titleCase } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import { newPassword } from '../_lib/new-password';

const REFRESH = [['admin-account'], ['admin-accounts'], ['admin-overview'], ['admin-signups'], ['admin-presence'], ['users']];
type Ask = 'password' | 'email' | 'status' | null;

/** The person's login (email, password, Google) and everything an admin can change about the account. */
export function LoginTab({ account: a }: { account: AccountDetail }) {
  const roles = useRoles();
  const team = useAdminOverview().data?.team ?? [];
  const member = a.ownOrganization ? team.find((u) => u.id === a.id) : undefined;
  const [form, setForm] = useState({ fullName: a.fullName, email: a.email, phone: a.phone ?? '', jobTitle: a.jobTitle ?? '' });
  const [password, setPassword] = useState('');
  const [ask, setAsk] = useState<Ask>(null);
  const locked = !!a.locked;
  const done = () => setAsk(null);

  const save = useMutationToast((v: Record<string, string>) => api.patch(`/admin/accounts/${a.id}`, v), { success: 'Saved', invalidate: REFRESH, onSuccess: done });
  const setPass = useMutationToast(() => api.post(`/admin/accounts/${a.id}/password`, { password }), { success: 'New password saved. Give it to the person now: it cannot be shown again later.', invalidate: REFRESH, onSuccess: done });
  const link = useMutationToast(() => api.post<{ delivered: boolean; email: string }>(`/admin/accounts/${a.id}/reset-link`), { success: (r) => (r.delivered ? `Reset link sent to ${r.email}` : `The email to ${r.email} could not be sent. Set a password here instead.`) });
  const signOut = useMutationToast(() => api.post(`/admin/accounts/${a.id}/sign-out`), { success: 'Signed out of all devices', invalidate: REFRESH });

  const changes = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()]).filter(([k, v]) => v !== (a[k as keyof typeof form] ?? '')));
  const strong = password.length >= 10 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password);
  const text = (k: keyof typeof form) => ({ value: form[k], disabled: locked, onChange: (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value }) });
  const copy = () => navigator.clipboard.writeText(password).then(() => toast.success('Password copied'), () => toast.error('Could not copy', 'Show the password and copy it by hand.'));
  const active = a.status === 'active';

  return (
    <div className="space-y-6 text-sm">
      {a.locked && <p className="rounded-lg bg-surface-2 p-3 text-muted">{a.locked}</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-4 font-semibold">Login and details</h2>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (changes.email) setAsk('email'); else save.mutate(changes); }}>
            <Field label="Login email" required><Input type="email" required autoComplete="off" {...text('email')} /></Field>
            <Field label="Name" required><Input required minLength={2} maxLength={120} {...text('fullName')} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone"><Input maxLength={40} {...text('phone')} /></Field>
              <Field label="Job title"><Input maxLength={80} {...text('jobTitle')} /></Field>
            </div>
            <Button type="submit" disabled={locked || !Object.keys(changes).length} loading={save.isPending && !ask}>Save changes</Button>
          </form>
        </Card>

        <Card className="p-5">
          <h2 className="mb-4 font-semibold">Password</h2>
          <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted">Password</dt><dd>{a.hasPassword ? '•••••••••• (set)' : 'Not set'}</dd>
            <dt className="text-muted">Last changed</dt><dd>{a.passwordChangedAt ? formatDateTime(a.passwordChangedAt) : 'Not recorded'}</dd>
            <dt className="text-muted">Google sign-in</dt><dd>{a.googleLinked ? 'Linked' : 'Not linked'}</dd>
            <dt className="text-muted">Last sign-in</dt><dd>{a.lastLoginAt ? formatDateTime(a.lastLoginAt) : 'Never'}</dd>
            <dt className="text-muted">Signed-in devices</dt><dd>{a.sessions}</dd>
          </dl>
          <p className="mb-4 text-xs text-muted">Nobody can read the current password, not even an admin: it is saved in a locked form. You can give the person a new one.</p>
          <Field label="New password" hint="At least 10 characters with a small letter, a capital letter and a number."><PasswordInput autoComplete="new-password" maxLength={128} disabled={locked} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" disabled={locked || !strong} onClick={() => setAsk('password')}><KeyRound className="h-4 w-4" /> Save new password</Button>
            <Button size="sm" variant="outline" disabled={locked} onClick={() => setPassword(newPassword())}><Wand2 className="h-4 w-4" /> Make one for me</Button>
            <Button size="sm" variant="outline" disabled={!password} onClick={copy}><Copy className="h-4 w-4" /> Copy</Button>
            <Button size="sm" variant="ghost" disabled={locked || !active} loading={link.isPending} onClick={() => link.mutate(undefined)}><Mail className="h-4 w-4" /> Email a reset link</Button>
          </div>
        </Card>
      </div>

      <Card className="space-y-6 p-5">
        <h2 className="font-semibold">Controls</h2>
        <section>
          <h3 className="mb-2 font-medium">Role</h3>
          <Select aria-label="Role" className="w-64" disabled={locked || save.isPending} value={a.role} onChange={(e) => save.mutate({ role: e.target.value })}>
            {(roles.data?.assignable.includes(a.role) ? roles.data.assignable : [a.role]).map((r) => <option key={r} value={r}>{roles.data?.roles.find((x) => x.key === r)?.label ?? titleCase(r)}</option>)}
          </Select>
          <p className="mt-1 text-xs text-muted">Changes what they can see and do, immediately.</p>
        </section>
        <section>
          <h3 className="mb-2 font-medium">Access</h3>
          <div className="flex flex-wrap gap-2">
            {a.status === 'pending' || a.status === 'rejected'
              ? <Link href="/signups" className="text-sm font-medium text-brand-600 hover:underline">{a.status === 'pending' ? 'Waiting for you to accept: open Signups' : 'Signup rejected: open Signups'}</Link>
              : <Button size="sm" variant={active ? 'danger' : 'primary'} disabled={locked} onClick={() => setAsk('status')}><Power className="h-4 w-4" /> {active ? 'Disable account' : 'Enable account'}</Button>}
            <Button size="sm" variant="outline" disabled={locked} loading={signOut.isPending} onClick={() => signOut.mutate(undefined)}><LogOut className="h-4 w-4" /> Sign out of all devices</Button>
          </div>
        </section>
        {member && <HandOver person={member} team={team} />}
      </Card>

      <ConfirmDialog open={ask === 'password'} onClose={done} loading={setPass.isPending} onConfirm={() => setPass.mutate(undefined)} title="Save the new password?" confirmLabel="Save password"
        message={`${a.fullName} will be signed out everywhere and must use the new password. They get an email saying it was changed (without the password).`} />
      <ConfirmDialog open={ask === 'email'} onClose={done} loading={save.isPending} onConfirm={() => save.mutate(changes)} title="Change the login email?" confirmLabel="Change email"
        message={<>{a.fullName} will sign in with <b>{changes.email}</b> instead of <b>{a.email}</b>. Both addresses get an email about it.</>} />
      <ConfirmDialog open={ask === 'status'} onClose={done} loading={save.isPending} danger={active} onConfirm={() => save.mutate({ status: active ? 'disabled' : 'active' })} title={active ? 'Disable this account?' : 'Enable this account?'} confirmLabel={active ? 'Disable' : 'Enable'}
        message={active ? `${a.fullName} cannot sign in until you enable the account again. Nothing is deleted.` : `${a.fullName} can sign in again.`} />
    </div>
  );
}

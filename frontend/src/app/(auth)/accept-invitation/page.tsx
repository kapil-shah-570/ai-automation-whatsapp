'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button, Field, Input } from '@/components/ui';
import { api, errorMessage } from '@/lib/api-client';
import { startSession } from '@/lib/auth';
import { acceptSchema } from '@/schemas/auth';
import type { User } from '@/types/api';

type Form = z.infer<typeof acceptSchema>;
function Accept() {
  const token = useSearchParams().get('token') ?? '';
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(acceptSchema) });
  if (!token) return <p className="text-sm text-red-600">Missing invitation token.</p>;
  return (
    <form
      onSubmit={handleSubmit(async (v) => {
        try {
          await startSession(await api.post<{ accessToken: string; user: User }>('/auth/accept-invitation', { token, fullName: v.fullName, password: v.password }));
          router.replace('/dashboard');
        } catch (e) { setError(errorMessage(e)); }
      })}
      className="space-y-4" noValidate
    >
      <div><h1 className="text-xl font-semibold">Join your team</h1><p className="mt-1 text-sm text-muted">Set up your account to accept the invitation.</p></div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <Field label="Full name" error={errors.fullName?.message}><Input autoComplete="name" {...register('fullName')} /></Field>
      <Field label="Password" error={errors.password?.message}><Input type="password" autoComplete="new-password" {...register('password')} /></Field>
      <Field label="Confirm password" error={errors.confirm?.message}><Input type="password" autoComplete="new-password" {...register('confirm')} /></Field>
      <Button type="submit" className="w-full" loading={isSubmitting}>Accept invitation</Button>
    </form>
  );
}
export default function AcceptInvitationPage() {
  return <Suspense><Accept /></Suspense>;
}

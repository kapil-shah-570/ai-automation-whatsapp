'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button, Field, Input } from '@/components/ui';
import { api, errorMessage } from '@/lib/api-client';
import { startSession } from '@/lib/auth';
import { registerSchema } from '@/schemas/auth';
import type { User } from '@/types/api';

type Form = z.infer<typeof registerSchema>;
export default function RegisterPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(registerSchema) });
  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      await startSession(await api.post<{ accessToken: string; user: User }>('/auth/register', { ...v, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }));
      router.replace('/dashboard');
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div><h1 className="text-xl font-semibold">Create your organization</h1><p className="mt-1 text-sm text-muted">You will be the organization administrator.</p></div>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
      <Field label="Organization name" error={errors.organizationName?.message} required><Input {...register('organizationName')} /></Field>
      <Field label="Your full name" error={errors.fullName?.message} required><Input autoComplete="name" {...register('fullName')} /></Field>
      <Field label="Work email" error={errors.email?.message} required><Input type="email" autoComplete="email" {...register('email')} /></Field>
      <Field label="Password" error={errors.password?.message} hint="10+ characters with upper, lower case and a number" required><Input type="password" autoComplete="new-password" {...register('password')} /></Field>
      <Button type="submit" className="w-full" loading={isSubmitting}>Create account</Button>
      <p className="text-center text-sm text-muted">Already registered? <Link href="/login" className="text-brand-600 hover:underline">Sign in</Link></p>
    </form>
  );
}

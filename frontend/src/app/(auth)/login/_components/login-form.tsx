'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { GoogleButton } from '@/components/auth/google-button';
import { Button, Field, Input, PasswordInput } from '@/components/ui';
import { api, errorMessage } from '@/lib/api-client';
import { IDLE_LIMIT_DAYS } from '@/lib/activity';
import { useSkipIfSignedIn } from '@/hooks/use-skip-if-signed-in';
import { startSession } from '@/lib/auth';
import { loginSchema } from '@/schemas/auth';
import type { User } from '@/types/api';

/** Why Google sign-in came back without a session (?google_error=…). */
const GOOGLE_ERRORS: Record<string, string> = {
  cancelled: 'Google sign-in was cancelled.',
  expired: 'Google sign-in took too long. Please try again.',
  not_configured: 'Google sign-in is not available right now.',
  unverified: 'Google has not verified this email address yet.',
  pending: 'Your account is waiting for an administrator to accept it. We will email you when it is ready.',
  rejected: 'Your signup was not accepted. Contact the administrator if you think this is a mistake.',
  disabled: 'This account has been disabled.',
  closed: 'Public registration is closed. Ask an administrator for an invitation.',
  invited: 'You have been invited to a team. Open the link in your invitation email to join.',
  use_password: 'An account with this email already exists. Sign in with your email and password.',
};

type Form = z.infer<typeof loginSchema>;

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next');
  const to = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
  useSkipIfSignedIn(to);
  const inactive = params.get('reason') === 'inactive';
  const googleError = params.get('google_error');
  const [error, setError] = useState<string | null>(googleError ? GOOGLE_ERRORS[googleError] ?? 'Google sign-in did not work. Please try again.' : null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(loginSchema) });
  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      await startSession(await api.post<{ accessToken: string; user: User }>('/auth/login', v));
      router.replace(to);
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div><h1 className="text-xl font-semibold">Sign in</h1><p className="mt-1 text-sm text-muted">Welcome back. Enter your credentials to continue.</p></div>
      {inactive && !error && <p role="status" className="rounded-lg bg-surface-2 px-3 py-2 text-sm">You were signed out after {IDLE_LIMIT_DAYS} days without activity. Please sign in again.</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
      <GoogleButton next={next} />
      <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="email" {...register('email')} /></Field>
      <Field label="Password" error={errors.password?.message}><PasswordInput autoComplete="current-password" {...register('password')} /></Field>
      <div className="flex justify-end"><Link href="/forgot-password" className="text-sm text-brand-600 hover:underline">Forgot password?</Link></div>
      <Button type="submit" className="w-full" loading={isSubmitting}>Sign in</Button>
      <p className="text-center text-sm text-muted">No account? <Link href="/register" className="text-brand-600 hover:underline">Create an organization</Link></p>
    </form>
  );
}

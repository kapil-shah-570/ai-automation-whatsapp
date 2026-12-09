'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button, Field, Input } from '@/components/ui';
import { api, errorMessage } from '@/lib/api-client';
import { resetSchema } from '@/schemas/auth';

type Form = z.infer<typeof resetSchema>;
function ResetForm() {
  const token = useSearchParams().get('token') ?? '';
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(resetSchema) });
  if (!token) return <p className="text-sm text-red-600">Missing reset token. Use the link from your email.</p>;
  if (done) return <div className="space-y-3"><h1 className="text-xl font-semibold">Password updated</h1><Link href="/login" className="text-brand-600 hover:underline">Sign in</Link></div>;
  return (
    <form onSubmit={handleSubmit(async (v) => { try { await api.post('/auth/reset-password', { token, password: v.password }); setDone(true); } catch (e) { setError(errorMessage(e)); } })} className="space-y-4" noValidate>
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <Field label="New password" error={errors.password?.message}><Input type="password" autoComplete="new-password" {...register('password')} /></Field>
      <Field label="Confirm password" error={errors.confirm?.message}><Input type="password" autoComplete="new-password" {...register('confirm')} /></Field>
      <Button type="submit" className="w-full" loading={isSubmitting}>Update password</Button>
    </form>
  );
}
export default function ResetPasswordPage() {
  return <Suspense><ResetForm /></Suspense>;
}

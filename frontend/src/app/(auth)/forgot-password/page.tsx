'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button, Field, Input } from '@/components/ui';
import { api, errorMessage } from '@/lib/api-client';
import { forgotSchema } from '@/schemas/auth';

type Form = z.infer<typeof forgotSchema>;
export default function ForgotPasswordPage() {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(forgotSchema) });
  const onSubmit = async (v: Form) => {
    try {
      const r = await api.post<{ message: string }>('/auth/forgot-password', v);
      setDone(r.message);
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  if (done) return <div className="space-y-4"><h1 className="text-xl font-semibold">Check your email</h1><p className="text-sm text-muted">{done}</p><Link href="/login" className="text-sm text-brand-600 hover:underline">Back to sign in</Link></div>;
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div><h1 className="text-xl font-semibold">Forgot password</h1><p className="mt-1 text-sm text-muted">We will email you a link to reset it.</p></div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="email" {...register('email')} /></Field>
      <Button type="submit" className="w-full" loading={isSubmitting}>Send reset link</Button>
      <p className="text-center text-sm"><Link href="/login" className="text-brand-600 hover:underline">Back to sign in</Link></p>
    </form>
  );
}

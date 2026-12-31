'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Building2, User as UserIcon } from 'lucide-react';
import { PendingApproval } from '@/components/auth/pending-approval';
import { Button, Field, Spinner } from '@/components/ui';
import { ApiError, api, errorMessage } from '@/lib/api-client';
import { startSession } from '@/lib/auth';
import { guessDialCountry } from '@/lib/dial-codes';
import { googleSignupSchema } from '@/schemas/auth';
import type { SignupResult } from '@/types/api';
import { IconInput } from '../_components/icon-input';
import { PhoneField } from '../_components/phone-field';

type Form = z.infer<typeof googleSignupSchema>;
interface Profile { email: string; fullName: string }

/** Last step of a Google signup: Google gave the name and email, we ask for the organization and phone. */
export default function GoogleSignupPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.get<Profile>('/auth/google/pending').then(setProfile).catch((e) => setError(errorMessage(e)));
  }, []);
  if (error) {
    return (
      <div className="space-y-4 text-center">
        <p role="alert" className="text-sm">{error}</p>
        <Link href="/register" className="text-sm font-medium text-brand-600 hover:underline">Back to signup</Link>
      </div>
    );
  }
  if (!profile) return <div className="flex justify-center py-10"><Spinner /></div>;
  return <FinishForm profile={profile} />;
}

function FinishForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const { register, control, handleSubmit, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(googleSignupSchema),
    mode: 'onTouched',
    defaultValues: { organizationName: '', fullName: profile.fullName, country: guessDialCountry(), phone: '' },
  });
  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      const r = await api.post<SignupResult>('/auth/google/complete', { ...v, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      if ('pendingApproval' in r) return setWaiting(true);
      await startSession(r);
      router.replace('/dashboard');
    } catch (e) {
      const details = e instanceof ApiError && Array.isArray(e.details) ? (e.details as { path?: string; message?: string }[]) : [];
      const known = details.filter((d): d is { path: keyof Form; message: string } => !!d.message && !!d.path && d.path in googleSignupSchema.shape);
      known.forEach((d) => setFieldError(d.path, { message: d.message }));
      setError(known.length ? 'Please correct the highlighted fields.' : errorMessage(e));
    }
  };
  if (waiting) return <PendingApproval email={profile.email} />;
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Almost done</h1>
        <p className="mt-1 text-sm text-muted">Signing up as <span className="font-medium text-default">{profile.email}</span>. Tell us about your organization.</p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
      <Field label="Organization name" error={errors.organizationName?.message} required><IconInput icon={Building2} placeholder="Acme Pvt. Ltd." autoComplete="organization" {...register('organizationName')} /></Field>
      <Field label="Your full name" error={errors.fullName?.message} required><IconInput icon={UserIcon} autoComplete="name" {...register('fullName')} /></Field>
      <div>
        <label htmlFor="google-signup-phone" className="mb-1 block text-sm font-medium">Mobile number <span className="text-red-500" aria-hidden>*</span></label>
        <Controller control={control} name="country" render={({ field: country }) => (
          <Controller control={control} name="phone" render={({ field, fieldState }) => (
            <PhoneField id="google-signup-phone" country={country.value} phone={field.value} onCountry={country.onChange} onPhone={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message ?? errors.country?.message} />
          )} />
        )} />
      </div>
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Create account</Button>
      <p className="text-center text-sm text-muted">Not you? <Link href="/register" className="font-medium text-brand-600 hover:underline">Use another account</Link></p>
    </form>
  );
}

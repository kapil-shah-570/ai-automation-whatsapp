'use client';
import Link from 'next/link';
import { forwardRef, useEffect, useState, type InputHTMLAttributes } from 'react';
import { useRouter } from 'next/navigation';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { ArrowLeft, ArrowRight, Building2, Mail, MailCheck, RotateCw, ShieldCheck, User as UserIcon, type LucideIcon } from 'lucide-react';
import { Button, Field } from '@/components/ui';
import { inputBase } from '@/components/ui/input-styles';
import { ApiError, api, errorMessage } from '@/lib/api-client';
import { guessDialCountry } from '@/lib/dial-codes';
import { startSession } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { registerSchema } from '@/schemas/auth';
import type { User } from '@/types/api';
import { PhoneField } from './_components/phone-field';
import { PasswordInput, PasswordStrength } from './_components/password-input';
import { CodeInput } from './_components/code-input';

type Form = z.infer<typeof registerSchema>;
interface Pending { signupToken: string; email: string; codeExpiresAt: string; resendAfterSec: number }
type Step = 'details' | 'code' | 'done';

const Alert = ({ children, tone = 'error' }: { children: React.ReactNode; tone?: 'error' | 'success' }) => (
  <p
    role={tone === 'error' ? 'alert' : 'status'}
    className={cn(
      'animate-fade-down rounded-lg px-3 py-2 text-sm',
      tone === 'error' ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
    )}
  >
    {children}
  </p>
);

/** Text box with an icon on the left. Takes the props react-hook-form's register() gives. */
const IconInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { icon: LucideIcon }>(({ icon: Icon, className, ...p }, ref) => (
  <div className="relative">
    <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
    <input ref={ref} className={cn(inputBase, 'h-10 pl-9', className)} {...p} />
  </div>
));
IconInput.displayName = 'IconInput';

function Stepper({ step }: { step: Step }) {
  const at = step === 'details' ? 0 : 1;
  const items = ['Your details', 'Verify email'];
  return (
    <div className="mb-6">
      <ol className="flex items-center gap-3 text-xs font-medium">
        {items.map((label, i) => {
          const done = i < at || step === 'done';
          const current = i === at && step !== 'done';
          return (
            <li key={label} className="flex flex-1 items-center gap-2">
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] transition-all duration-500',
                  done ? 'border-emerald-500 bg-emerald-500 text-white' : current ? 'border-brand-600 bg-brand-600 text-white shadow-[0_0_0_4px] shadow-brand-500/15' : 'border-default text-muted',
                )}
              >
                {done ? '✓' : i + 1}
              </span>
              <span className={cn('transition-colors duration-300', current || done ? 'text-default' : 'text-muted')}>{label}</span>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-emerald-500 transition-all duration-700 ease-out" style={{ width: step === 'details' ? '50%' : step === 'code' ? '85%' : '100%' }} />
      </div>
    </div>
  );
}

export default function RegisterPage() {
  const [step, setStep] = useState<Step>('details');
  const [back, setBack] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [details, setDetails] = useState<Form | null>(null);
  const go = (next: Step, isBack = false) => { setBack(isBack); setStep(next); };
  return (
    <div className="overflow-hidden">
      <Stepper step={step} />
      {/* The key restarts the slide animation on each step change. */}
      <div key={step} className={back ? 'animate-step-back' : 'animate-step-in'}>
        {step === 'details' && <DetailsStep defaults={details} onSent={(p, v) => { setDetails(v); setPending(p); go('code'); }} />}
        {step === 'code' && pending && <CodeStep pending={pending} onPending={setPending} onBack={() => go('details', true)} onDone={() => go('done')} />}
        {step === 'done' && <DoneStep name={details?.fullName} />}
      </div>
    </div>
  );
}

function DetailsStep({ defaults, onSent }: { defaults: Form | null; onSent: (p: Pending, v: Form) => void }) {
  const [error, setError] = useState<string | null>(null);
  const { register, control, handleSubmit, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
    defaultValues: defaults ?? { organizationName: '', fullName: '', email: '', country: guessDialCountry(), phone: '', password: '', confirmPassword: '' },
  });
  const password = useWatch({ control, name: 'password' }) ?? '';
  const confirm = useWatch({ control, name: 'confirmPassword' }) ?? '';

  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      const p = await api.post<Pending>('/auth/register', { ...v, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      onSent(p, v);
    } catch (e) {
      // Show the server's reason on the field it is about, not a generic "validation failed".
      const details = e instanceof ApiError && Array.isArray(e.details) ? (e.details as { path?: string; message?: string }[]) : [];
      const known = details.filter((d): d is { path: keyof Form; message: string } => !!d.message && !!d.path && d.path in registerSchema.shape);
      known.forEach((d) => setFieldError(d.path, { message: d.message }));
      setError(known.length ? 'Please correct the highlighted fields.' : errorMessage(e));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Create your organization</h1>
        <p className="mt-1 text-sm text-muted">Start free in under a minute. You will be the organization administrator.</p>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Organization name" error={errors.organizationName?.message} required><IconInput icon={Building2} placeholder="Acme Pvt. Ltd." autoComplete="organization" {...register('organizationName')} /></Field>
        <Field label="Your full name" error={errors.fullName?.message} required><IconInput icon={UserIcon} placeholder="Full name" autoComplete="name" {...register('fullName')} /></Field>
      </div>
      <Field label="Work email" error={errors.email?.message} hint="We will send a 6-digit code here" required><IconInput icon={Mail} type="email" placeholder="you@company.com" autoComplete="email" {...register('email')} /></Field>
      <div>
        <label htmlFor="signup-phone" className="mb-1 block text-sm font-medium">Mobile number <span className="text-red-500" aria-hidden>*</span></label>
        <Controller
          control={control}
          name="phone"
          render={({ field, fieldState }) => (
            <Controller
              control={control}
              name="country"
              render={({ field: countryField }) => (
                <PhoneField
                  id="signup-phone"
                  country={countryField.value}
                  phone={field.value}
                  onCountry={countryField.onChange}
                  onPhone={field.onChange}
                  onBlur={field.onBlur}
                  error={fieldState.error?.message ?? errors.country?.message}
                />
              )}
            />
          )}
        />
      </div>
      <Field label="Password" error={errors.password?.message} required>
        <PasswordInput autoComplete="new-password" placeholder="Create a password" {...register('password')} />
      </Field>
      {password && <PasswordStrength value={password} />}
      <Field label="Confirm password" error={errors.confirmPassword?.message} required>
        <PasswordInput autoComplete="new-password" placeholder="Type it again" matched={!!confirm && confirm === password} {...register('confirmPassword')} />
      </Field>
      <Button type="submit" size="lg" className="group w-full" loading={isSubmitting}>
        {isSubmitting ? 'Sending code…' : <>Continue <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></>}
      </Button>
      <p className="text-center text-sm text-muted">Already registered? <Link href="/login" className="font-medium text-brand-600 hover:underline">Sign in</Link></p>
    </form>
  );
}

function CodeStep({ pending, onPending, onBack, onDone }: { pending: Pending; onPending: (p: Pending) => void; onBack: () => void; onDone: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState('      ');
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [waitUntil, setWaitUntil] = useState(() => Date.now() + pending.resendAfterSec * 1000);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const wait = Math.max(0, Math.ceil((waitUntil - now) / 1000));
  const total = pending.resendAfterSec || 60;

  const verify = async (value: string) => {
    if (verifying) return;
    if (!/^\d{6}$/.test(value)) { setError('Enter all 6 digits of the code.'); setShake((n) => n + 1); return; }
    setError(null);
    setVerifying(true);
    try {
      const session = await api.post<{ accessToken: string; user: User }>('/auth/register/verify', { signupToken: pending.signupToken, code: value });
      await startSession(session);
      onDone();
      // A moment for the success animation, then into the app.
      setTimeout(() => router.replace('/dashboard'), 1400);
    } catch (e) {
      setError(errorMessage(e));
      setShake((n) => n + 1);
      setCode('      ');
      setVerifying(false);
    }
  };

  const resend = async () => {
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      const p = await api.post<Pending>('/auth/register/resend', { signupToken: pending.signupToken });
      onPending({ ...pending, ...p });
      setWaitUntil(Date.now() + p.resendAfterSec * 1000);
      setCode('      ');
      setNotice('A new code is on its way. Earlier codes no longer work.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setResending(false);
    }
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); void verify(code); }} className="space-y-5" noValidate>
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 animate-pop dark:bg-brand-900/30 dark:text-brand-300">
          <MailCheck className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Check your email</h1>
        <p className="mt-1 text-sm text-muted">Enter the 6-digit code we sent to<br /><span className="font-medium text-default">{pending.email}</span></p>
      </div>
      {error && <Alert>{error}</Alert>}
      {notice && !error && <Alert tone="success">{notice}</Alert>}
      <CodeInput key={shake} value={code} onChange={(v) => { setCode(v); if (error) setError(null); }} onComplete={(v) => void verify(v)} error={!!error && shake > 0} disabled={verifying} />
      <Button type="submit" size="lg" className="w-full" loading={verifying}>
        <ShieldCheck className="h-4 w-4" /> {verifying ? 'Verifying…' : 'Verify and create account'}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-muted transition hover:text-default">
          <ArrowLeft className="h-3.5 w-3.5" /> Change details
        </button>
        <button
          type="button"
          onClick={resend}
          disabled={wait > 0 || resending}
          className="inline-flex items-center gap-2 font-medium text-brand-600 transition hover:text-brand-700 disabled:cursor-not-allowed disabled:text-muted"
        >
          {wait > 0 ? (
            <>
              <svg viewBox="0 0 20 20" className="h-4 w-4 -rotate-90" aria-hidden>
                <circle cx="10" cy="10" r="8" fill="none" strokeWidth="2.5" className="stroke-current opacity-20" />
                <circle cx="10" cy="10" r="8" fill="none" strokeWidth="2.5" strokeLinecap="round" className="stroke-brand-500 transition-all duration-1000 ease-linear" strokeDasharray={50.27} strokeDashoffset={50.27 * (1 - wait / total)} />
              </svg>
              Resend in {wait}s
            </>
          ) : (
            <><RotateCw className={cn('h-3.5 w-3.5', resending && 'animate-spin')} /> Resend code</>
          )}
        </button>
      </div>
      <p className="text-center text-xs text-muted">The code expires in 10 minutes. Can&apos;t find it? Check your spam or promotions folder.</p>
    </form>
  );
}

function DoneStep({ name }: { name?: string }) {
  return (
    <div className="py-6 text-center" role="status">
      <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50 animate-pop dark:bg-emerald-950/40">
        <svg viewBox="0 0 52 52" className="h-11 w-11" aria-hidden>
          <circle cx="26" cy="26" r="24" fill="none" className="stroke-emerald-500/30" strokeWidth="3" />
          <path className="auth-check-path stroke-emerald-500" fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" d="M15 27 l7 7 l15 -16" />
        </svg>
      </div>
      <h1 className="mt-5 text-xl font-semibold tracking-tight">You&apos;re all set{name ? `, ${name.split(' ')[0]}` : ''}!</h1>
      <p className="mt-1 text-sm text-muted">Your account is verified. Opening your dashboard…</p>
      <div className="mx-auto mt-5 h-1 w-40 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full w-full origin-left animate-[auth-fill_1.3s_ease-out_both] rounded-full bg-emerald-500" />
      </div>
    </div>
  );
}

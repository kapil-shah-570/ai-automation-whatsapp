'use client';
import { useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button, Field, Input, PasswordInput } from '@/components/ui';
import { api, errorMessage } from '@/lib/api-client';
import { IDLE_LIMIT_DAYS } from '@/lib/activity';
import { useSkipIfSignedIn } from '@/hooks/use-skip-if-signed-in';
import { startSession } from '@/lib/auth';
import type { User } from '@/types/api';

/** Same accounts as the main app; only admins get past the console guard. */
export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next');
  const to = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  useSkipIfSignedIn(to);
  const inactive = params.get('reason') === 'inactive';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await startSession(await api.post<{ accessToken: string; user: User }>('/auth/login', { email, password }));
      router.replace(to);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div><h1 className="text-xl font-semibold">Admin sign in</h1><p className="mt-1 text-sm text-muted">For organization admins. Use your normal AutomateAI account.</p></div>
      {inactive && !error && <p role="status" className="rounded-lg bg-surface-2 px-3 py-2 text-sm">You were signed out after {IDLE_LIMIT_DAYS} days without activity. Please sign in again.</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
      <Field label="Email"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label="Password"><PasswordInput autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      <Button type="submit" className="w-full" loading={busy}>Sign in</Button>
    </form>
  );
}

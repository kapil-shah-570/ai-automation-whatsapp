'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, errorMessage } from '@/lib/api-client';
import { PageLoader } from '@/components/ui/spinner';

function Verify() {
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<{ status: 'loading' | 'ok' | 'error'; msg?: string }>({ status: 'loading' });
  useEffect(() => {
    if (!token) return;
    api.post('/auth/verify-email', { token }).then(() => setState({ status: 'ok' }), (e) => setState({ status: 'error', msg: errorMessage(e) }));
  }, [token]);
  if (!token) return <p className="text-center text-sm text-red-600">Missing verification token.</p>;
  if (state.status === 'loading') return <PageLoader label="Verifying…" />;
  return (
    <div className="space-y-3 text-center">
      <h1 className="text-xl font-semibold">{state.status === 'ok' ? 'Email verified' : 'Verification failed'}</h1>
      {state.msg && <p className="text-sm text-muted">{state.msg}</p>}
      <Link href="/dashboard" className="text-brand-600 hover:underline">Continue</Link>
    </div>
  );
}
export default function VerifyEmailPage() {
  return <Suspense><Verify /></Suspense>;
}

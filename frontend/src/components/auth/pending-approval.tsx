import Link from 'next/link';
import { Hourglass } from 'lucide-react';

/** Shown after signup when an administrator has to accept the account before it works. */
export function PendingApproval({ email }: { email?: string }) {
  return (
    <div className="py-6 text-center" role="status">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300"><Hourglass className="h-7 w-7" /></div>
      <h1 className="mt-5 text-xl font-semibold tracking-tight">Waiting for approval</h1>
      <p className="mt-2 text-sm text-muted">Your signup was received. An administrator will check it, and we will email {email ? <span className="font-medium text-default">{email}</span> : 'you'} when you can sign in.</p>
      <Link href="/login" className="mt-5 inline-block text-sm font-medium text-brand-600 hover:underline">Back to sign in</Link>
    </div>
  );
}

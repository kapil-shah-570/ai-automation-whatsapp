'use client';
import { Suspense } from 'react';
import { ShieldCheck } from 'lucide-react';
import { LoginForm } from '@/components/auth/login-form';

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-app px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white"><ShieldCheck className="h-5 w-5" /></span>
          <span className="text-xl font-semibold">AutomateAI Admin</span>
        </div>
        <div className="rounded-xl border border-default bg-surface p-6 shadow-sm sm:p-8"><Suspense><LoginForm /></Suspense></div>
      </div>
    </main>
  );
}

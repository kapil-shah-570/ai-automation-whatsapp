'use client';
import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/stores/auth-store';
import { loadSession } from '@/lib/auth';
import { PageLoader } from '@/components/ui/spinner';

/** Client-side guard: bootstraps the session from the refresh cookie, redirects anonymous users. */
export const AuthGuard = ({ children }: { children: ReactNode }) => {
  const status = useAuthStore((s) => s.status);
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (status === 'loading') void loadSession();
  }, [status]);
  useEffect(() => {
    if (status === 'anonymous') router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, router, pathname]);
  if (status !== 'authenticated') return <div className="flex h-screen items-center justify-center"><PageLoader label="Loading workspace…" /></div>;
  return <>{children}</>;
};

/** Page-level permission gate (UI only; backend enforces). */
export const RequirePermission = ({ permission, children }: { permission: string; children: ReactNode }) => {
  const perms = useAuthStore((s) => s.me?.permissions ?? []);
  if (!perms.includes(permission)) {
    return <div className="rounded-xl border border-default bg-surface p-10 text-center"><p className="font-medium">Access restricted</p><p className="mt-1 text-sm text-muted">Your role does not include the “{permission}” permission.</p></div>;
  }
  return <>{children}</>;
};

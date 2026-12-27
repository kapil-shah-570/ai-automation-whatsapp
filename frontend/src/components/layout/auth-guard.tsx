'use client';
import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/stores/auth-store';
import { loadSession } from '@/lib/auth';
import { trackActivity, wasIdleTooLong } from '@/lib/activity';
import { PageLoader } from '@/components/ui/page-loader';

/** Client-side guard: bootstraps the session from the refresh cookie, redirects anonymous users. */
export const AuthGuard = ({ children }: { children: ReactNode }) => {
  const status = useAuthStore((s) => s.status);
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (status === 'loading') void loadSession();
  }, [status]);
  useEffect(() => (status === 'authenticated' ? trackActivity() : undefined), [status]);
  useEffect(() => {
    if (status === 'anonymous') router.replace(`/login?next=${encodeURIComponent(pathname)}${wasIdleTooLong() ? '&reason=inactive' : ''}`);
  }, [status, router, pathname]);
  if (status !== 'authenticated') return <div className="flex h-screen items-center justify-center"><PageLoader label="Loading workspace…" /></div>;
  return <>{children}</>;
};

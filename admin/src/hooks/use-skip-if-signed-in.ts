'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { refreshAccessToken } from '@/lib/api-client';
import { loadSession } from '@/lib/auth';
import { useAuthStore } from '@/stores/auth-store';

/**
 * For the sign-in and signup pages: someone already signed in on this browser goes straight into the app.
 * Checked when the page opens and when the person comes back to this tab, as they may have signed in in another one.
 */
export const useSkipIfSignedIn = (to: string) => {
  const status = useAuthStore((s) => s.status);
  const router = useRouter();
  useEffect(() => {
    if (status === 'authenticated') { router.replace(to); return; }
    const check = () => {
      if (document.visibilityState === 'hidden') return;
      // No session, or the server is not answering: the form simply stays.
      refreshAccessToken(0).then((t) => (t ? loadSession() : undefined)).catch(() => undefined);
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [status, router, to]);
};

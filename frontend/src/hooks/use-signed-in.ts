'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { maybeSignedIn, onOtherTab } from '@/lib/activity';
import { refreshAccessToken } from '@/lib/api-client';
import { loadSession } from '@/lib/auth';
import { useAuthStore } from '@/stores/auth-store';

/** For the public website: is this browser signed in? Answers at once from what the browser remembers; SessionCheck then confirms it. */
export const useSignedIn = () => {
  const status = useAuthStore((s) => s.status);
  const maybe = useSyncExternalStore(onOtherTab, maybeSignedIn, () => false);
  return status === 'authenticated' || (status === 'loading' && maybe);
};

/** Confirms the session with the server on public pages. Visitors who never signed in cause no request. */
export function SessionCheck() {
  useEffect(() => {
    const check = () => {
      const s = useAuthStore.getState();
      if (!maybeSignedIn()) { if (s.status === 'authenticated') s.clear(); return; }
      if (s.status === 'authenticated' || document.visibilityState === 'hidden') return;
      refreshAccessToken(0).then((t) => (t ? loadSession() : s.clear())).catch(() => undefined); // server not answering: keep what we show
    };
    check();
    const stop = onOtherTab(check);
    document.addEventListener('visibilitychange', check);
    return () => { stop(); document.removeEventListener('visibilitychange', check); };
  }, []);
  return null;
}

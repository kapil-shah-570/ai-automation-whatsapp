'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api-client';

const NOT_SET_UP = process.env.NODE_ENV === 'development'
  ? 'Google sign-in needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env. See "Continue with Google" in the README.'
  : 'Google sign-in is not available right now. Please use your email below.';

/** "Continue with Google" and the "or" line below it. Until Google is set up on the server, a click explains that instead. */
export function GoogleButton({ next }: { next?: string | null }) {
  const [off, setOff] = useState(false);
  const [message, setMessage] = useState(false);
  useEffect(() => {
    let live = true;
    api.get<{ google: boolean }>('/auth/providers').then((p) => { if (live) setOff(!p.google); }).catch(() => { /* the email form still works */ });
    return () => { live = false; };
  }, []);
  return (
    <div className="space-y-4">
      {/* A full page visit, not a client-side link: the server redirects to Google. */}
      <a
        href={`/api/v1/auth/google${next ? `?next=${encodeURIComponent(next)}` : ''}`}
        onClick={(e) => { if (off) { e.preventDefault(); setMessage(true); } }}
        className="flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-default bg-surface text-sm font-medium transition hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
      >
        <svg viewBox="0 0 48 48" className="h-4.5 w-4.5" aria-hidden>
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
        Continue with Google
      </a>
      {message && <p role="alert" className="text-sm text-amber-700 dark:text-amber-400">{NOT_SET_UP}</p>}
      <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-[var(--border)]" />or use your email<span className="h-px flex-1 bg-[var(--border)]" /></div>
    </div>
  );
}

'use client';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { api } from '@/lib/api-client';

/** Reports each page the signed-in person opens, for the admin's activity records. Address only, no search text. */
export function PageTracker() {
  const pathname = usePathname();
  const last = useRef('');
  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    api.post('/user-activity/page', { path: pathname }).catch(() => { /* never disturbs the person's work */ });
  }, [pathname]);
  return null;
}

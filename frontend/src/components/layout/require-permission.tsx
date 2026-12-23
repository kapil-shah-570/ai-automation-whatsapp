'use client';
import type { ReactNode } from 'react';
import { useAuthStore } from '@/stores/auth-store';

/** Page-level permission gate (UI only; backend enforces). */
export const RequirePermission = ({ permission, children }: { permission: string; children: ReactNode }) => {
  const perms = useAuthStore((s) => s.me?.permissions ?? []);
  if (!perms.includes(permission)) {
    return <div className="rounded-xl border border-default bg-surface p-10 text-center"><p className="font-medium">Access restricted</p><p className="mt-1 text-sm text-muted">Your role does not include the “{permission}” permission.</p></div>;
  }
  return <>{children}</>;
};

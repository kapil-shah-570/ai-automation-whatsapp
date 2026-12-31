'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ExternalLink, LogOut, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui';
import { logout } from '@/lib/auth';
import { MAIN_APP_URL, mainAppUrl } from '@/lib/main-app';
import { cn } from '@/lib/utils';
import { useWaitingSignups } from '@/features/admin/lib/hooks';
import { useAuthStore } from '@/stores/auth-store';
import { ADMIN_PERMISSION, MAIN_APP_LINKS, NAV } from '@/config/navigation';

export const AdminShell = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname();
  const me = useAuthStore((s) => s.me);
  const isAdmin = !!me?.permissions.includes(ADMIN_PERMISSION);
  const waiting = useWaitingSignups(!!me?.platformOwner).data ?? 0;
  const nav = NAV.filter((i) => (!i.ownerOnly || me?.user.role === 'super_admin') && (!i.platformOwner || me?.platformOwner));

  return (
    <div className="flex min-h-screen bg-app">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-default bg-surface md:flex" aria-label="Admin navigation">
        <div className="flex h-14 items-center gap-2 border-b border-default px-4">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white"><ShieldCheck className="h-4 w-4" /></span>
          <div className="min-w-0"><p className="truncate text-sm font-semibold">Admin</p><p className="truncate text-xs text-muted">{me?.organization.name}</p></div>
        </div>
        <nav className="flex-1 px-2 py-3">
          <ul className="space-y-1">
            {nav.map((i) => {
              const active = i.href === '/' ? pathname === '/' : pathname.startsWith(i.href);
              return (
                <li key={i.href}>
                  <Link href={i.href} aria-current={active ? 'page' : undefined} className={cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition', active ? 'bg-brand-50 font-medium text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' : 'text-muted hover:bg-surface-2 hover:text-default')}>
                    <i.icon className="h-4 w-4" /> {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="space-y-1 border-t border-default p-3 text-sm">
          {isAdmin && MAIN_APP_LINKS.map((l) => (
            <a key={l.path} href={mainAppUrl(l.path)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-muted hover:bg-surface-2 hover:text-default"><l.icon className="h-4 w-4" /> {l.label}{l.path === '/team' && waiting > 0 && <span className="ml-auto rounded-full bg-red-600 px-1.5 text-xs font-medium text-white" title="Signups waiting for you">{waiting}</span>}</a>
          ))}
          <a href={MAIN_APP_URL} className="flex items-center gap-2 rounded-lg px-3 py-2 text-muted hover:bg-surface-2 hover:text-default"><ExternalLink className="h-4 w-4" /> Open main app</a>
          <p className="truncate px-3 pt-1 text-xs text-muted">{me?.user.email}</p>
          <button onClick={() => void logout()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-muted hover:bg-surface-2 hover:text-default"><LogOut className="h-4 w-4" /> Sign out</button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Small screens: top bar instead of the sidebar */}
        <header className="flex items-center gap-2 overflow-x-auto border-b border-default bg-surface px-3 py-2 md:hidden">
          <ShieldCheck className="h-5 w-5 shrink-0 text-brand-600" />
          {nav.map((i) => <Link key={i.href} href={i.href} className={cn('rounded-md px-2 py-1 text-sm whitespace-nowrap', (i.href === '/' ? pathname === '/' : pathname.startsWith(i.href)) ? 'bg-brand-50 text-brand-700' : 'text-muted')}>{i.label}</Link>)}
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6">
          {isAdmin ? children : (
            <div className="rounded-xl border border-default bg-surface p-10 text-center">
              <p className="font-medium">Admins only</p>
              <p className="mt-1 text-sm text-muted">Your role does not have access to the admin control center.</p>
              <div className="mt-4 flex justify-center gap-2">
                <a href={MAIN_APP_URL}><Button variant="outline">Go to the main app</Button></a>
                <Button variant="ghost" onClick={() => void logout()}>Sign out</Button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

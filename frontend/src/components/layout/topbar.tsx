'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, LogOut, Menu, Monitor, Moon, Sun, User as UserIcon } from 'lucide-react';
import { Breadcrumbs } from './breadcrumbs';
import { useUiStore } from '@/stores/ui-store';
import { useAuthStore } from '@/stores/auth-store';
import { logout } from '@/lib/auth';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';

export const Topbar = () => {
  const router = useRouter();
  const { setMobileNav, theme, setTheme } = useUiStore();
  const me = useAuthStore((s) => s.me);
  const can = usePermission();
  const [menu, setMenu] = useState(false);
  const unread = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
    refetchInterval: 30_000,
    enabled: can('notifications:read'),
    retry: false,
  });
  const nextTheme = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-default bg-surface/90 px-4 backdrop-blur">
      <button className="rounded-md p-1.5 hover:bg-surface-2 lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu className="h-5 w-5" /></button>
      <Breadcrumbs />
      <div className="ml-auto flex items-center gap-1">
        <span className="mr-2 hidden text-sm text-muted md:inline">{me?.organization.name}</span>
        <button className="rounded-md p-2 hover:bg-surface-2" onClick={() => setTheme(nextTheme)} aria-label={`Theme: ${theme}. Switch to ${nextTheme}`} title={`Theme: ${theme}`}><ThemeIcon className="h-4 w-4" /></button>
        <Link href="/notifications" className="relative rounded-md p-2 hover:bg-surface-2" aria-label={`Notifications${unread.data?.count ? ` (${unread.data.count} unread)` : ''}`}>
          <Bell className="h-4 w-4" />
          {!!unread.data?.count && <span className="absolute top-1 right-1 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] leading-4 text-white">{unread.data.count > 99 ? '99+' : unread.data.count}</span>}
        </Link>
        <div className="relative">
          <button onClick={() => setMenu((m) => !m)} className="flex items-center gap-2 rounded-md p-1 hover:bg-surface-2" aria-haspopup="menu" aria-expanded={menu}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">{me?.user.fullName?.[0]?.toUpperCase() ?? '?'}</span>
          </button>
          {menu && (
            <div role="menu" className="absolute right-0 mt-2 w-56 rounded-lg border border-default bg-surface py-1 shadow-lg" onMouseLeave={() => setMenu(false)}>
              <div className="border-b border-default px-3 py-2">
                <p className="truncate text-sm font-medium">{me?.user.fullName}</p>
                <p className="truncate text-xs text-muted">{me?.user.email}</p>
              </div>
              <Link role="menuitem" href="/settings" onClick={() => setMenu(false)} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-surface-2"><UserIcon className="h-4 w-4" /> Profile & settings</Link>
              <button role="menuitem" onClick={async () => { await logout(); router.replace('/login'); }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-surface-2"><LogOut className="h-4 w-4" /> Sign out</button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronsLeft, ChevronsRight, Zap } from 'lucide-react';
import { NAVIGATION } from '@/config/navigation';
import { usePermission } from '@/lib/permissions';
import { useUiStore } from '@/stores/ui-store';
import { cn } from '@/lib/utils';

export const Sidebar = () => {
  const pathname = usePathname();
  const can = usePermission();
  const { sidebarCollapsed: collapsed, toggleSidebar, mobileNavOpen, setMobileNav } = useUiStore();

  return (
    <>
      {mobileNavOpen && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMobileNav(false)} aria-hidden />}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-default bg-surface transition-all lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
          collapsed ? 'lg:w-16' : 'lg:w-60',
          mobileNavOpen ? 'w-64 translate-x-0' : 'w-64 -translate-x-full',
        )}
        aria-label="Main navigation"
      >
        <div className="flex h-14 items-center gap-2 border-b border-default px-4">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white"><Zap className="h-4 w-4" /></span>
          {!collapsed && <span className="truncate font-semibold">AutomateAI</span>}
        </div>
        <nav className="flex-1 overflow-y-auto px-2 py-3">
          {NAVIGATION.map((group) => {
            const items = group.items.filter((i) => can(i.permission));
            if (!items.length) return null;
            return (
              <div key={group.label} className="mb-4">
                {!collapsed && <p className="mb-1 px-3 text-[11px] font-semibold tracking-wider text-muted uppercase">{group.label}</p>}
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMobileNav(false)}
                          title={collapsed ? item.label : undefined}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition',
                            active ? 'bg-brand-50 font-medium text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' : 'text-muted hover:bg-surface-2 hover:text-default',
                            collapsed && 'lg:justify-center lg:px-0',
                          )}
                        >
                          <item.icon className="h-4 w-4 shrink-0" />
                          <span className={cn(collapsed && 'lg:hidden')}>{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>
        <button onClick={toggleSidebar} className="hidden items-center gap-2 border-t border-default px-4 py-3 text-sm text-muted hover:text-default lg:flex" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" /> Collapse</>}
        </button>
      </aside>
    </>
  );
};

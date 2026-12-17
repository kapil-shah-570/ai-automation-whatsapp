'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, ChevronsLeft, ChevronsRight, Zap } from 'lucide-react';
import { NAVIGATION, PRIMARY_NAV, type NavItem } from '@/config/navigation';
import { usePermission } from '@/lib/permissions';
import { useUiStore } from '@/stores/ui-store';
import { cn } from '@/lib/utils';

export const Sidebar = () => {
  const pathname = usePathname();
  const can = usePermission();
  const { sidebarCollapsed: collapsed, toggleSidebar, mobileNavOpen, setMobileNav, moreToolsOpen, toggleMoreTools } = useUiStore();
  const moreGroups = NAVIGATION.map((g) => ({ ...g, items: g.items.filter((i) => can(i.permission)) })).filter((g) => g.items.length);
  const inMore = moreGroups.some((g) => g.items.some((i) => pathname === i.href || pathname.startsWith(`${i.href}/`)));
  const showMore = moreToolsOpen || inMore;
  const link = (item: NavItem, big = false) => {
    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onClick={() => setMobileNav(false)}
          title={collapsed ? item.label : undefined}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex items-center gap-3 rounded-lg px-3 transition',
            big ? 'py-2.5 text-[15px]' : 'py-1.5 text-sm',
            active ? 'bg-brand-50 font-medium text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' : 'text-muted hover:bg-surface-2 hover:text-default',
            collapsed && 'lg:justify-center lg:px-0',
          )}
        >
          <item.icon className={cn('shrink-0', big ? 'h-5 w-5' : 'h-4 w-4')} />
          <span className={cn(collapsed && 'lg:hidden')}>{item.label}</span>
        </Link>
      </li>
    );
  };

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
          <ul className="space-y-1">{PRIMARY_NAV.filter((i) => can(i.permission)).map((i) => link(i, true))}</ul>
          {moreGroups.length > 0 && (
            <div className="mt-5 border-t border-default pt-3">
              <button onClick={toggleMoreTools} aria-expanded={showMore} className={cn('flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-xs font-semibold tracking-wider text-muted uppercase hover:text-default', collapsed && 'lg:justify-center lg:px-0')}>
                <span className={cn(collapsed && 'lg:hidden')}>More tools</span>
                <ChevronDown className={cn('h-4 w-4 transition', showMore && 'rotate-180')} />
              </button>
              {showMore && moreGroups.map((group) => (
                <div key={group.label} className="mt-3">
                  {!collapsed && <p className="mb-1 px-3 text-[11px] font-medium text-muted/80">{group.label}</p>}
                  <ul className="space-y-0.5">{group.items.map((i) => link(i))}</ul>
                </div>
              ))}
            </div>
          )}
        </nav>
        <button onClick={toggleSidebar} className="hidden items-center gap-2 border-t border-default px-4 py-3 text-sm text-muted hover:text-default lg:flex" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" /> Collapse</>}
        </button>
      </aside>
    </>
  );
};

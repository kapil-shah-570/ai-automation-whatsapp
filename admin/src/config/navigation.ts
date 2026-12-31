import { Activity, BarChart3, ClipboardList, Inbox, LayoutDashboard, ScrollText, UserCog, UserPlus, UserRoundPlus, ListChecks, MapPinned, Send, Users, type LucideIcon } from 'lucide-react';

/** Admin permission: organization admins and super admins. */
export const ADMIN_PERMISSION = 'users:manage';

export interface NavItem { href: string; label: string; icon: LucideIcon; /** Shown only to super admins. */ ownerOnly?: boolean; /** Shown to the platform owner: the .env admin and super admins. */ platformOwner?: boolean }

/** Side menu of the admin console, in order. */
export const NAV: NavItem[] = [
  { href: '/', label: 'Overview & team', icon: LayoutDashboard },
  { href: '/users', label: 'Users & logins', icon: UserCog },
  { href: '/signups', label: 'Signups', icon: UserRoundPlus, platformOwner: true },
  { href: '/people', label: 'People & data', icon: Users },
  { href: '/tasks', label: 'Tasks', icon: ClipboardList },
  { href: '/usage', label: 'Sending & usage', icon: BarChart3 },
  { href: '/sends', label: 'Bulk sends', icon: Send },
  { href: '/messages', label: 'Message records', icon: ListChecks },
  { href: '/leads', label: 'Lead searches', icon: MapPinned },
  { href: '/activity', label: 'Activity', icon: Activity },
  { href: '/website-messages', label: 'Website messages', icon: Inbox, ownerOnly: true },
];

/** Admin screens that live in the main app (they were taken out of its user menu). Shown at the bottom of the admin menu. */
export const MAIN_APP_LINKS: { path: string; label: string; icon: LucideIcon }[] = [
  { path: '/team', label: 'Team & invitations', icon: UserPlus },
  { path: '/audit-logs', label: 'Audit logs', icon: ScrollText },
];

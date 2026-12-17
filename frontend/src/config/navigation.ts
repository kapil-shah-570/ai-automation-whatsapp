import {
  Home, Send, LayoutDashboard, Users, Upload, Filter, Megaphone, MessageCircle, Mail, MessagesSquare, Bot, BookOpen, Sparkles, Share2,
  CalendarDays, History, TrendingUp, Layers, Workflow, LayoutTemplate, CheckSquare, FileText, Plug, Bell, UserCog, ScrollText, Settings, type LucideIcon,
} from 'lucide-react';

export interface NavItem { href: string; label: string; icon: LucideIcon; permission?: string }
export interface NavGroup { label: string; items: NavItem[] }

/** The simple everyday menu: what a front-desk handler needs, nothing more. */
export const PRIMARY_NAV: NavItem[] = [
  { href: '/dashboard', label: 'Home', icon: Home },
  { href: '/conversations', label: 'Inbox', icon: MessagesSquare, permission: 'conversations:read' },
  { href: '/send/whatsapp', label: 'Send WhatsApp', icon: MessageCircle, permission: 'campaigns:write' },
  { href: '/send/email', label: 'Send Email', icon: Send, permission: 'campaigns:write' },
  { href: '/send/both', label: 'Send to both', icon: Layers, permission: 'campaigns:write' },
  { href: '/customers', label: 'Contacts', icon: Users, permission: 'customers:read' },
  { href: '/history', label: 'Message history', icon: History, permission: 'conversations:read' },
  { href: '/ai-setup', label: 'AI Auto-Reply', icon: Bot, permission: 'ai:use' },
  { href: '/insights', label: 'Social insights', icon: TrendingUp, permission: 'social:read' },
  { href: '/automations', label: 'Automations', icon: Workflow, permission: 'automation:read' },
  { href: '/integrations', label: 'Connections', icon: Plug, permission: 'integrations:manage' },
  { href: '/settings', label: 'Settings', icon: Settings },
];

/** Advanced tools, shown under "More tools". */
export const NAVIGATION: NavGroup[] = [
  { label: 'Overview', items: [{ href: '/analytics', label: 'Analytics', icon: LayoutDashboard, permission: 'analytics:read' }] },
  {
    label: 'CRM',
    items: [
      { href: '/imports', label: 'Imports', icon: Upload, permission: 'imports:manage' },
      { href: '/segments', label: 'Segments', icon: Filter, permission: 'customers:read' },
    ],
  },
  {
    label: 'Engagement',
    items: [
      { href: '/campaigns', label: 'Campaigns', icon: Megaphone, permission: 'campaigns:read' },
      { href: '/whatsapp', label: 'WhatsApp templates', icon: MessageCircle, permission: 'whatsapp:manage' },
      { href: '/email', label: 'Email templates', icon: Mail, permission: 'campaigns:read' },
    ],
  },
  {
    label: 'AI',
    items: [
      { href: '/knowledge-base', label: 'Knowledge Base', icon: BookOpen, permission: 'knowledge:manage' },
      { href: '/ai-assistant', label: 'AI testing & logs', icon: Bot, permission: 'ai:use' },
      { href: '/marketing', label: 'AI Marketing', icon: Sparkles, permission: 'marketing:use' },
    ],
  },
  {
    label: 'Social',
    items: [
      { href: '/social-media', label: 'Social Media', icon: Share2, permission: 'social:read' },
      { href: '/content-calendar', label: 'Content Calendar', icon: CalendarDays, permission: 'social:read' },
    ],
  },
  {
    label: 'Automation',
    items: [
      { href: '/automation', label: 'Workflows', icon: Workflow, permission: 'automation:read' },
      { href: '/workflow-templates', label: 'Templates', icon: LayoutTemplate, permission: 'automation:read' },
      { href: '/approvals', label: 'Approvals', icon: CheckSquare, permission: 'approvals:read' },
    ],
  },
  {
    label: 'Insights',
    items: [{ href: '/reports', label: 'Reports', icon: FileText, permission: 'analytics:read' }],
  },
  {
    label: 'Administration',
    items: [
      { href: '/notifications', label: 'Notifications', icon: Bell, permission: 'notifications:read' },
      { href: '/team', label: 'Team', icon: UserCog, permission: 'users:read' },
      { href: '/audit-logs', label: 'Audit Logs', icon: ScrollText, permission: 'audit:read' },
    ],
  },
];

export const ROUTE_LABELS: Record<string, string> = {
  ...Object.fromEntries([...PRIMARY_NAV, ...NAVIGATION.flatMap((g) => g.items)].map((i) => [i.href.slice(1), i.label])),
  dashboard: 'Home', send: 'Send', whatsapp: 'WhatsApp', email: 'Email', analytics: 'Analytics',
};

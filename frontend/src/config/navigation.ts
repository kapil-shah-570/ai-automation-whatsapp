import {
  LayoutDashboard, Users, Upload, Filter, Megaphone, MessageCircle, Mail, MessagesSquare, Bot, BookOpen, Sparkles, Share2,
  CalendarDays, Workflow, LayoutTemplate, CheckSquare, BarChart3, FileText, Plug, Bell, UserCog, ScrollText, Settings, type LucideIcon,
} from 'lucide-react';

export interface NavItem { href: string; label: string; icon: LucideIcon; permission?: string }
export interface NavGroup { label: string; items: NavItem[] }

export const NAVIGATION: NavGroup[] = [
  { label: 'Overview', items: [{ href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'analytics:read' }] },
  {
    label: 'CRM',
    items: [
      { href: '/customers', label: 'Customers', icon: Users, permission: 'customers:read' },
      { href: '/imports', label: 'Imports', icon: Upload, permission: 'imports:manage' },
      { href: '/segments', label: 'Segments', icon: Filter, permission: 'customers:read' },
    ],
  },
  {
    label: 'Engagement',
    items: [
      { href: '/campaigns', label: 'Campaigns', icon: Megaphone, permission: 'campaigns:read' },
      { href: '/conversations', label: 'Inbox', icon: MessagesSquare, permission: 'conversations:read' },
      { href: '/whatsapp', label: 'WhatsApp', icon: MessageCircle, permission: 'whatsapp:manage' },
      { href: '/email', label: 'Email', icon: Mail, permission: 'email:manage' },
    ],
  },
  {
    label: 'AI',
    items: [
      { href: '/ai-assistant', label: 'AI Assistant', icon: Bot, permission: 'ai:use' },
      { href: '/knowledge-base', label: 'Knowledge Base', icon: BookOpen, permission: 'knowledge:manage' },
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
    items: [
      { href: '/analytics', label: 'Analytics', icon: BarChart3, permission: 'analytics:read' },
      { href: '/reports', label: 'Reports', icon: FileText, permission: 'analytics:read' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { href: '/integrations', label: 'Integrations', icon: Plug, permission: 'integrations:manage' },
      { href: '/notifications', label: 'Notifications', icon: Bell, permission: 'notifications:read' },
      { href: '/team', label: 'Team', icon: UserCog, permission: 'users:read' },
      { href: '/audit-logs', label: 'Audit Logs', icon: ScrollText, permission: 'audit:read' },
      { href: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export const ROUTE_LABELS: Record<string, string> = Object.fromEntries(NAVIGATION.flatMap((g) => g.items.map((i) => [i.href.slice(1), i.label])));

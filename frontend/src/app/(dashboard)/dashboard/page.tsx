'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Bot, CheckSquare, ChevronRight, Inbox, ListTodo, Mail, MessageCircle, MessageSquare, ShieldAlert, Users } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { StatCard } from '@/components/shared/stat-card';
import { Card, CardBody, CardHeader, ErrorState } from '@/components/ui';
import { DailyBars } from '@/components/analytics/charts';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatPercent, formatDateTime, timeAgo } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';
import type { AnalyticsOverview, Conversation, Me } from '@/types/api';
import { ActionTile } from './_components/action-tile';
import { TimezoneBanner } from '@/components/shared/timezone-banner';
import { SetupGuide } from './_components/setup-guide';

export default function DashboardPage() {
  const me = useAuthStore((s) => s.me);
  const can = usePermission();
  const q = useQuery({ queryKey: ['analytics-overview', 30], queryFn: () => api.get<AnalyticsOverview>('/analytics/overview?days=30'), enabled: can('analytics:read'), refetchInterval: 60_000 });
  const attention = useQuery({ queryKey: ['conversations', { escalated: 'true', status: 'open', home: true }], queryFn: () => api.list<Conversation>('/conversations?escalated=true&status=open&limit=5'), enabled: can('conversations:read'), refetchInterval: 30_000 });
  const org = useQuery({ queryKey: ['org-current'], queryFn: () => api.get<Me['organization']>('/organizations/current') });
  const aiSettings = (org.data?.settings as unknown as { ai?: { autoReplyEnabled?: boolean; emailAutoReplyEnabled?: boolean } } | undefined)?.ai;
  const aiOn = [aiSettings?.autoReplyEnabled && 'WhatsApp', aiSettings?.emailAutoReplyEnabled && 'Email'].filter(Boolean).join(' + ');
  const needHuman = attention.data?.meta?.total ?? attention.data?.data.length ?? 0;
  const d = q.data;
  const wa = d?.messages.channels.whatsapp;
  const em = d?.messages.channels.email;
  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome, ${me?.user.fullName?.split(' ')[0] ?? ''}`} description={<>{me?.organization.name}{d && <span className="ml-2 text-xs text-muted">Last 30 days · updated {formatDateTime(d.generatedAt)}</span>}</>} />
      <TimezoneBanner />
      <SetupGuide />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {can('campaigns:write') && <ActionTile href="/send/whatsapp" icon={<MessageCircle className="h-6 w-6" />} color="bg-green-600" title="Send WhatsApp" sub="Message many contacts at once" />}
        {can('campaigns:write') && <ActionTile href="/send/email" icon={<Mail className="h-6 w-6" />} color="bg-sky-600" title="Send Email" sub="Newsletter, offer or update" />}
        {can('conversations:read') && <ActionTile href="/conversations" icon={<Inbox className="h-6 w-6" />} color="bg-brand-600" title="Open Inbox" sub={needHuman ? `${needHuman} waiting for a person` : 'All caught up'} highlight={needHuman > 0} />}
        {can('ai:use') && <ActionTile href="/ai-setup" icon={<Bot className="h-6 w-6" />} color="bg-purple-600" title="AI Auto-Reply" sub={aiOn ? `On for ${aiOn}` : 'Off: turn it on'} />}
      </div>

      {can('conversations:read') && !!attention.data?.data.length && (
        <Card>
          <CardHeader title="Needs your attention" description="The AI handed these to your team." />
          <ul className="divide-y divide-default">
            {attention.data.data.map((c) => (
              <li key={c._id}>
                <Link href={`/conversations?id=${c._id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
                  {c.channel === 'email' ? <Mail className="h-4 w-4 shrink-0 text-sky-600" /> : <MessageCircle className="h-4 w-4 shrink-0 text-green-600" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{c.customerId?.fullName}</span>
                    <span className="block truncate text-xs text-muted">{c.escalated?.reason ?? c.lastMessagePreview}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted">{timeAgo(c.lastMessageAt)}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {!can('analytics:read') ? null : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Customers" value={d?.customers.total} icon={<Users className="h-4 w-4" />} hint={d ? `+${d.customers.newInPeriod} in 30 days` : undefined} />
            <StatCard label="Open conversations" value={d?.conversations.open} icon={<MessageSquare className="h-4 w-4" />} hint={d ? `${d.conversations.escalated} escalated` : undefined} />
            <StatCard label="AI automation rate" value={d ? (d.ai.automationRate === null ? '—' : formatPercent(d.ai.automationRate)) : undefined} icon={<Bot className="h-4 w-4" />} hint={d ? `${d.ai.total} AI interactions` : undefined} />
            <StatCard label="Pending approvals" value={d?.work.approvalsPending} icon={<CheckSquare className="h-4 w-4" />} hint={<Link href="/approvals" className="text-brand-600 hover:underline">Review</Link>} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Messages per day" description="Outbound and inbound, WhatsApp + email." />
              <CardBody><DailyBars data={d?.messages.daily ?? []} series={[{ key: 'outbound', label: 'Outbound', className: 'bg-brand-600' }, { key: 'inbound', label: 'Inbound', className: 'bg-green-500' }]} /></CardBody>
            </Card>
            <Card>
              <CardHeader title="Delivery" />
              <CardBody className="space-y-3 text-sm">
                {[['WhatsApp', wa], ['Email', em]].map(([label, c]) => {
                  const s = c as AnalyticsOverview['messages']['channels'][string] | undefined;
                  return (
                    <div key={label as string}>
                      <p className="font-medium">{label as string}</p>
                      {s ? <p className="text-muted">{s.outbound} sent · {formatPercent(s.outbound ? s.delivered / s.outbound : null)} delivered · {s.failed} failed · {s.blocked} blocked by policy</p> : <p className="text-muted">No messages.</p>}
                    </div>
                  );
                })}
              </CardBody>
            </Card>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Open tasks" value={d?.work.tasksOpen} icon={<ListTodo className="h-4 w-4" />} hint={d?.work.tasksOverdue ? <span className="text-red-600">{d.work.tasksOverdue} overdue</span> : 'none overdue'} />
            <StatCard label="Workflow runs (30d)" value={d ? Object.values(d.automation.runsByStatus).reduce((a, b) => a + b, 0) : undefined} hint={d?.automation.runsByStatus.failed ? <span className="text-red-600">{d.automation.runsByStatus.failed} failed</span> : undefined} icon={<AlertTriangle className="h-4 w-4" />} />
            <StatCard label="Opted in (WhatsApp / email)" value={d ? `${d.customers.consent.whatsappOptedIn} / ${d.customers.consent.emailOptedIn}` : undefined} hint={d ? `${d.customers.consent.optedOut} opted out` : undefined} />
          </div>
          <p className="text-xs text-muted">All figures are computed live from your data. <Link href="/analytics" className="text-brand-600 hover:underline">Full analytics →</Link></p>
        </>
      )}
    </div>
  );
}

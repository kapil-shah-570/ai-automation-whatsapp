'use client';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, ClipboardList, Inbox, Users } from 'lucide-react';
import { StatCard } from '@/components/shared/stat-card';
import { Card } from '@/components/ui';
import { mainAppUrl } from '@/lib/main-app';
import { cn } from '@/lib/utils';
import type { AdminOverview } from '../lib/types';

/** Company-wide numbers plus a "needs attention" bar. */
export const OverviewStats = ({ data }: { data?: AdminOverview }) => {
  const t = data?.totals;
  const days = data?.days ?? 7;
  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Team" value={t?.activeUsers} hint={`${t?.activeLast24h ?? 0} active today · ${t?.disabledUsers ?? 0} disabled`} icon={<Users className="h-4 w-4" />} />
        <StatCard label="Open tasks" value={t?.openTasks} hint={<span className={cn(t?.overdueTasks && 'text-red-600')}>{t?.overdueTasks ?? 0} overdue · {t?.unassignedTasks ?? 0} unassigned</span>} icon={<ClipboardList className="h-4 w-4" />} />
        <StatCard label={`Done in ${days}d`} value={t?.tasksCompleted} hint={`${t?.whatsappSent ?? 0} WhatsApp · ${t?.emailsSent ?? 0} emails sent`} icon={<CheckCircle2 className="h-4 w-4" />} />
        <StatCard label="Waiting on someone" value={t ? t.unassignedConversations + t.pendingApprovals : undefined} hint={`${t?.unassignedConversations ?? 0} unassigned chats · ${t?.pendingApprovals ?? 0} approvals`} icon={<Inbox className="h-4 w-4" />} />
      </div>
      {!!t && (t.overdueTasks > 0 || t.unassignedConversations > 0 || t.pendingApprovals > 0) && (
        <Card className="mb-6 flex flex-wrap items-center gap-3 border-amber-300 p-4 text-sm">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          <span className="font-medium">Needs attention:</span>
          {t.overdueTasks > 0 && <Link className="underline" href="/tasks?due=overdue">{t.overdueTasks} overdue tasks</Link>}
          {t.unassignedConversations > 0 && <a className="underline" href={mainAppUrl('/conversations')}>{t.unassignedConversations} unassigned chats</a>}
          {t.pendingApprovals > 0 && <a className="underline" href={mainAppUrl('/approvals')}>{t.pendingApprovals} approvals waiting</a>}
        </Card>
      )}
    </>
  );
};

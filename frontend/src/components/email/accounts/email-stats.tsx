'use client';
import { useQuery } from '@tanstack/react-query';
import { StatCard } from '@/components/shared/stat-card';
import { api } from '@/lib/api-client';
import { formatPercent } from '@/lib/utils';

/** Last 30 days of email: sent, delivered, opened, failed, blocked. */
export function EmailStats() {
  const stats = useQuery({ queryKey: ['email-analytics'], queryFn: () => api.get<{ sent: number; delivered: number; opened: number; openRateEstimated: number; failed: number; blocked: number }>('/email/analytics') });
  if (!stats.data) return null;
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
      <StatCard label="Sent (30d)" value={stats.data.sent} /><StatCard label="Delivered" value={stats.data.delivered} hint="needs provider webhooks" />
      <StatCard label="Opened" value={stats.data.opened} hint={`${formatPercent(stats.data.openRateEstimated)} estimated`} /><StatCard label="Failed" value={stats.data.failed} /><StatCard label="Blocked by policy" value={stats.data.blocked} />
    </div>
  );
}

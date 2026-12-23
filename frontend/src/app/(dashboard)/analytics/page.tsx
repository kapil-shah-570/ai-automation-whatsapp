'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/page-header';
import { RequirePermission } from '@/components/layout/require-permission';
import { StatCard } from '@/components/shared/stat-card';
import { Card, CardBody, CardHeader, ErrorState, PageLoader, Select } from '@/components/ui';
import { BreakdownBars, DailyBars, Funnel } from '@/components/analytics/charts';
import { api } from '@/lib/api-client';
import { formatPercent } from '@/lib/utils';
import type { AnalyticsOverview } from '@/types/api';

export default function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ['analytics-overview', days], queryFn: () => api.get<AnalyticsOverview>(`/analytics/overview?days=${days}`) });
  const d = q.data;
  return (
    <RequirePermission permission="analytics:read">
      <PageHeader title="Analytics" description={d ? `Live from your data · time zone ${d.timezone}` : 'Live from your data'}
        actions={<Select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-36">{[7, 30, 90, 365].map((n) => <option key={n} value={n}>Last {n} days</option>)}</Select>} />
      {q.isLoading ? <PageLoader /> : q.error || !d ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="New customers" value={d.customers.newInPeriod} hint={`${d.customers.total} total`} />
            <StatCard label="Campaign messages sent" value={d.campaigns.period.sent} hint={`${d.campaigns.period.blocked} blocked by consent/limits`} />
            <StatCard label="AI escalation rate" value={d.ai.escalationRate === null ? '—' : formatPercent(d.ai.escalationRate)} hint={d.ai.avgConfidence === null ? 'no AI activity' : `avg confidence ${formatPercent(d.ai.avgConfidence)}`} />
            <StatCard label="AI feedback" value={`${d.ai.feedback.up} 👍 / ${d.ai.feedback.down} 👎`} />
          </div>
          <Card><CardHeader title="Activity per day" /><CardBody><DailyBars data={d.messages.daily} series={[{ key: 'outbound', label: 'Outbound messages', className: 'bg-brand-600' }, { key: 'inbound', label: 'Inbound messages', className: 'bg-green-500' }, { key: 'newCustomers', label: 'New customers', className: 'bg-amber-400' }]} /></CardBody></Card>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card><CardHeader title="Campaign funnel" description="Campaigns launched in the period." /><CardBody><Funnel steps={[{ label: 'Targeted', value: d.campaigns.period.targeted }, { label: 'Sent', value: d.campaigns.period.sent }, { label: 'Delivered', value: d.campaigns.period.delivered }, { label: 'Read / opened', value: d.campaigns.period.read }]} /></CardBody></Card>
            <Card><CardHeader title="Lead status" /><CardBody><BreakdownBars data={d.customers.byLeadStatus} /></CardBody></Card>
            <Card><CardHeader title="Customer sources" description="New in period" /><CardBody><BreakdownBars data={d.customers.bySource} /></CardBody></Card>
            <Card><CardHeader title="AI outcomes" /><CardBody><BreakdownBars data={d.ai.byAction} empty="No AI interactions in this period." /></CardBody></Card>
            <Card><CardHeader title="Workflow runs" /><CardBody><BreakdownBars data={d.automation.runsByStatus} empty="No workflow runs in this period." /></CardBody></Card>
            <Card><CardHeader title="Social posts" /><CardBody><BreakdownBars data={d.social.postsByStatus} empty="No social posts in this period." /></CardBody></Card>
          </div>
          <Card>
            <CardHeader title="Channels" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              {Object.entries(d.messages.channels).length ? Object.entries(d.messages.channels).map(([ch, s]) => (
                <div key={ch} className="text-sm">
                  <p className="font-medium capitalize">{ch}</p>
                  <dl className="mt-2 grid grid-cols-3 gap-2 text-muted">
                    <div><dt>Sent</dt><dd className="text-lg font-semibold text-gray-900 dark:text-gray-100">{s.outbound}</dd></div>
                    <div><dt>Delivered</dt><dd className="text-lg font-semibold text-gray-900 dark:text-gray-100">{formatPercent(s.outbound ? s.delivered / s.outbound : null)}</dd></div>
                    <div><dt>Read{ch === 'email' ? ' (est.)' : ''}</dt><dd className="text-lg font-semibold text-gray-900 dark:text-gray-100">{formatPercent(s.outbound ? s.read / s.outbound : null)}</dd></div>
                    <div><dt>Failed</dt><dd>{s.failed}</dd></div><div><dt>Blocked</dt><dd>{s.blocked}</dd></div><div><dt>Inbound</dt><dd>{s.inbound}</dd></div>
                  </dl>
                </div>
              )) : <p className="text-sm text-muted">No messages in this period.</p>}
            </CardBody>
          </Card>
        </div>
      )}
    </RequirePermission>
  );
}

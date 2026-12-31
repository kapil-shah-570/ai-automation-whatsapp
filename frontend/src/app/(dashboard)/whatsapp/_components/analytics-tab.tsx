'use client';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardBody, CardHeader, PageLoader } from '@/components/ui';
import { StatCard } from '@/components/shared/stat-card';
import { api } from '@/lib/api-client';

interface WaAnalytics { byStatus: { _id: { direction: string; status: string }; count: number }[]; byDay: { _id: { day: string; direction: string }; count: number }[]; topErrors: { _id: { code?: string; message?: string }; count: number }[]; note: string }

export function AnalyticsTab() {
  const q = useQuery({ queryKey: ['wa-analytics'], queryFn: () => api.get<WaAnalytics>('/whatsapp/analytics') });
  if (q.isLoading || !q.data) return <PageLoader />;
  const out = (s: string) => q.data!.byStatus.filter((x) => x._id.direction === 'outbound' && x._id.status === s).reduce((a, b) => a + b.count, 0);
  const inbound = q.data.byStatus.filter((x) => x._id.direction === 'inbound').reduce((a, b) => a + b.count, 0);
  const days = [...new Set(q.data.byDay.map((d) => d._id.day))].map((day) => ({ day: day.slice(5), Outbound: q.data!.byDay.find((d) => d._id.day === day && d._id.direction === 'outbound')?.count ?? 0, Inbound: q.data!.byDay.find((d) => d._id.day === day && d._id.direction === 'inbound')?.count ?? 0 }));
  const sentTotal = out('sent') + out('delivered') + out('read');
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <StatCard label="Sent (accepted)" value={sentTotal} /><StatCard label="Delivered" value={out('delivered') + out('read')} hint="provider-confirmed" /><StatCard label="Read" value={out('read')} hint="if receipts enabled" />
        <StatCard label="Failed" value={out('failed')} /><StatCard label="Blocked by policy" value={out('blocked')} /><StatCard label="Inbound" value={inbound} />
      </div>
      <Card><CardHeader title="Last 30 days" description={q.data.note} /><CardBody className="h-72">
        <ResponsiveContainer width="100%" height="100%"><BarChart data={days}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="day" fontSize={12} /><YAxis fontSize={12} allowDecimals={false} /><Tooltip /><Legend /><Bar dataKey="Outbound" fill="#337dfc" radius={[3, 3, 0, 0]} /><Bar dataKey="Inbound" fill="#8b5cf6" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
      </CardBody></Card>
      {!!q.data.topErrors.length && <Card><CardHeader title="Top failure reasons" /><ul className="divide-y divide-[var(--border)] text-sm">{q.data.topErrors.map((e, i) => <li key={i} className="flex justify-between gap-3 px-5 py-2"><span className="min-w-0 break-words">{e._id.message ?? 'Unknown'} <span className="text-xs text-muted">({e._id.code})</span></span><b>{e.count}</b></li>)}</ul></Card>}
    </div>
  );
}

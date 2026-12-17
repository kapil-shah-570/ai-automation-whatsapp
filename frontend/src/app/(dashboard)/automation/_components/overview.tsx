'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, CardBody, CardHeader } from '@/components/ui';
import { api } from '@/lib/api-client';
import { formatNumber } from '@/lib/utils';
import type { AutomationStats } from '@/types/api';

export const Overview = () => {
  const q = useQuery({ queryKey: ['automation-stats'], queryFn: () => api.get<AutomationStats>('/automation/stats?days=30') });
  const s = q.data;
  const total = s ? Object.values(s.runs).reduce((a, b) => a + (b ?? 0), 0) : 0;
  const tiles = [
    ['Active workflows', s?.workflows.active ?? 0], ['Runs (30 days)', total], ['Completed', s?.runs.completed ?? 0],
    ['Failed', s?.runs.failed ?? 0], ['In progress', (s?.runs.running ?? 0) + (s?.runs.waiting ?? 0) + (s?.runs.waiting_approval ?? 0)],
  ] as const;
  const max = Math.max(1, ...(s?.daily ?? []).map((d) => (d.completed ?? 0) + (d.failed ?? 0) + (d.running ?? 0) + (d.waiting ?? 0) + (d.cancelled ?? 0) + (d.waiting_approval ?? 0)));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map(([l, v]) => <Card key={l}><CardBody><p className="text-xs text-muted">{l}</p><p className="mt-1 text-2xl font-semibold">{q.isLoading ? '…' : formatNumber(v)}</p></CardBody></Card>)}
      </div>
      <Card>
        <CardHeader title="Runs per day" description="Completed (green) and failed (red), last 30 days." />
        <CardBody>
          {s?.daily.length ? (
            <div className="flex h-40 items-end gap-1">
              {s.daily.map((d) => {
                const ok = d.completed ?? 0; const bad = d.failed ?? 0; const other = (d.running ?? 0) + (d.waiting ?? 0) + (d.cancelled ?? 0) + (d.waiting_approval ?? 0);
                return (
                  <div key={d.date} className="flex flex-1 flex-col-reverse" title={`${d.date}: ${ok} completed, ${bad} failed, ${other} other`}>
                    <div className="bg-green-500" style={{ height: `${(ok / max) * 150}px` }} />
                    <div className="bg-red-500" style={{ height: `${(bad / max) * 150}px` }} />
                    <div className="bg-gray-300 dark:bg-gray-600" style={{ height: `${(other / max) * 150}px` }} />
                  </div>
                );
              })}
            </div>
          ) : <p className="text-sm text-muted">No runs in the last 30 days.</p>}
        </CardBody>
      </Card>
      {!!s?.topFailing.length && (
        <Card>
          <CardHeader title="Most failures" />
          <ul className="divide-y divide-default">
            {s.topFailing.map((f) => (
              <li key={f.workflowId} className="flex items-center gap-3 p-4 text-sm">
                <Link href={`/automation/${f.workflowId}`} className="font-medium text-brand-600 hover:underline">{f.name}</Link>
                <Badge tone="red">{f.failed} failed</Badge>
                <span className="line-clamp-1 flex-1 text-xs text-muted">{f.lastError}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
};

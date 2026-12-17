'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ChevronRight, Circle } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui';
import { api } from '@/lib/api-client';
import type { SetupStatus } from '@/types/api';

/** "Getting started" checklist built from real data, plus any broken connections to fix. */
export function SetupGuide() {
  const q = useQuery({ queryKey: ['messaging-setup'], queryFn: () => api.get<SetupStatus>('/messaging/setup'), refetchInterval: 60_000 });
  if (!q.data) return null;
  const { steps, done, total, problems } = q.data;
  const next = steps.find((s) => !s.done);
  return (
    <div className="space-y-4">
      {problems.length > 0 && (
        <Card className="border-red-300">
          <CardHeader title="Fix these connections" description="Messages cannot go out through these until they are fixed." />
          <CardBody className="space-y-2 text-sm">
            {problems.map((p) => (
              <Link key={`${p.provider}-${p.account}`} href="/integrations" className="flex items-start gap-3 rounded-lg p-2 hover:bg-surface-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span className="flex-1"><b>{p.label}</b>{p.account !== 'default' && <span className="text-muted"> ({p.account})</span>}<br /><span className="text-muted">{p.message}</span></span>
                <ChevronRight className="h-4 w-4 text-muted" />
              </Link>
            ))}
          </CardBody>
        </Card>
      )}
      {done < total && (
        <Card>
          <CardHeader
            title={`Getting started: ${done} of ${total} done`}
            description={next ? <>Next: <b>{next.title}</b></> : undefined}
          />
          <CardBody>
            <div className="mb-4 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${Math.round((done / total) * 100)}%` }} /></div>
            <ol className="grid gap-2 md:grid-cols-2">
              {steps.map((s, i) => (
                <li key={s.key}>
                  <Link href={s.href} className={`flex items-start gap-3 rounded-lg border p-3 text-sm hover:bg-surface-2 ${s === next ? 'border-brand-400' : 'border-default'}`}>
                    {s.done ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-muted" />}
                    <span className="flex-1">
                      <span className={`font-medium ${s.done ? 'text-muted line-through' : ''}`}>{i + 1}. {s.title}</span>
                      {!s.done && <span className="mt-0.5 block text-xs text-muted">{s.hint}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

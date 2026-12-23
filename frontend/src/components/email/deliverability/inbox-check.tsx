'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { Badge, Card, CardBody } from '@/components/ui';
import { api } from '@/lib/api-client';
import { LEVEL } from './check-styles';
import { CapacityLine } from './capacity-line';
import { DomainChecks } from './domain-checks';
import type { InboxCheckResult } from './types';

/** Live "will this land in the inbox?" check for the email being written. */
export function InboxCheck({ subject, html, text, purpose, audience, sender }: { subject: string; html: string; text?: string; purpose: 'marketing' | 'service'; audience?: number; sender?: { provider: string; accountKey: string } | null }) {
  const [input, setInput] = useState({ subject, html, text, purpose, audience, sender });
  useEffect(() => { const t = setTimeout(() => setInput({ subject, html, text, purpose, audience, sender }), 700); return () => clearTimeout(t); }, [subject, html, text, purpose, audience, sender]);
  const q = useQuery({
    queryKey: ['inbox-check', input], enabled: !!input.subject.trim() || !!input.text?.trim(), retry: false,
    queryFn: () => api.post<InboxCheckResult>('/email/deliverability/check', { subject: input.subject, html: input.html, text: input.text, purpose: input.purpose, audienceSize: input.audience || undefined, ...(input.sender ?? {}) }),
  });
  const r = q.data;
  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><ShieldCheck className="h-4 w-4" /> Inbox check</p>
          {r && <Badge tone={LEVEL[r.overall].tone}>{LEVEL[r.overall].label}</Badge>}
        </div>
        {!r && <p className="text-xs text-muted">{q.isFetching ? 'Checking…' : 'Write a subject and message to check spam risk.'}</p>}
        {r && (
          <>
            {r.content.issues.length ? (
              <ul className="space-y-1.5 text-xs">
                {r.content.issues.map((i) => (
                  <li key={i.message} className="flex gap-1.5">
                    <span className={i.severity === 'high' ? 'text-red-600' : i.severity === 'medium' ? 'text-amber-600' : 'text-muted'}>●</span>
                    <span>{i.message}{i.fix && <span className="text-muted"> {i.fix}</span>}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-xs text-green-700 dark:text-green-400">The wording looks clean.</p>}
            {r.sender ? (
              <div className="space-y-2 border-t border-default pt-3">
                <p className="text-xs font-medium">Sender {r.sender.fromEmail} <Badge tone={r.sender.domain.overall === 'pass' || r.sender.domain.overall === 'info' ? 'green' : r.sender.domain.overall === 'warn' ? 'yellow' : 'red'}>{r.sender.domain.overall === 'fail' ? 'Domain needs fixing' : r.sender.domain.overall === 'warn' ? 'Domain OK, can improve' : 'Domain set up'}</Badge></p>
                {r.sender.domain.overall !== 'pass' && <DomainChecks report={{ ...r.sender.domain, checks: r.sender.domain.checks.filter((c) => c.status !== 'pass') }} />}
                <CapacityLine capacity={r.sender.capacity} audience={audience} />
              </div>
            ) : <p className="border-t border-default pt-3 text-xs text-amber-700 dark:text-amber-400">No email sender connected yet.</p>}
          </>
        )}
      </CardBody>
    </Card>
  );
}

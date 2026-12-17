'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, AlertTriangle, XCircle, Info, ShieldCheck } from 'lucide-react';
import { Badge, Card, CardBody } from '@/components/ui';
import { api } from '@/lib/api-client';
import { formatNumber } from '@/lib/utils';

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';
export interface DomainReport { domain: string; provider?: string; overall: CheckStatus; checks: { key: string; label: string; status: CheckStatus; detail: string; fix?: string }[] }
export interface SenderReport {
  provider: string; accountKey: string; fromEmail: string; status: string; domain: DomainReport;
  capacity: { dailyCap: number | null; reason: string | null; warmupDay: number | null; sentToday: number; remainingToday: number | null; daysNeeded: number | null };
}
export interface InboxCheckResult { overall: 'good' | 'check' | 'risky'; content: { level: 'good' | 'check' | 'risky'; score: number; issues: { severity: 'high' | 'medium' | 'low'; message: string; fix?: string }[] }; sender: SenderReport | null }

const ICON = { pass: CheckCircle2, warn: AlertTriangle, fail: XCircle, info: Info } as const;
const COLOR = { pass: 'text-green-600', warn: 'text-amber-600', fail: 'text-red-600', info: 'text-blue-600' } as const;
export const LEVEL = { good: { tone: 'green', label: 'Likely inbox' }, check: { tone: 'yellow', label: 'Check these' }, risky: { tone: 'red', label: 'Spam risk' } } as const;

/** DNS checks of one sender domain, each with a plain-language fix. */
export function DomainChecks({ report }: { report: DomainReport }) {
  return (
    <ul className="space-y-2 text-sm">
      {report.checks.map((c) => {
        const Icon = ICON[c.status];
        return (
          <li key={c.key} className="flex gap-2">
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${COLOR[c.status]}`} aria-label={c.status} />
            <div><p><b>{c.label}</b>: {c.detail}</p>{c.fix && c.status !== 'pass' && <p className="text-xs text-muted">How to fix: {c.fix}</p>}</div>
          </li>
        );
      })}
    </ul>
  );
}

export function CapacityLine({ capacity, audience }: { capacity: SenderReport['capacity']; audience?: number }) {
  if (capacity.dailyCap === null) return <p className="text-xs text-muted">No daily limit on this sender{capacity.sentToday ? ` · ${formatNumber(capacity.sentToday)} bulk emails sent today` : ''}.</p>;
  return (
    <p className="text-xs text-muted">
      Today&apos;s limit: <b className="text-default">{formatNumber(capacity.dailyCap)}</b> ({capacity.reason}) · {formatNumber(capacity.sentToday)} sent, {formatNumber(capacity.remainingToday ?? 0)} left.
      {audience && capacity.daysNeeded && capacity.daysNeeded > 1 ? <> Sending to {formatNumber(audience)} people will take about <b className="text-default">{capacity.daysNeeded} days</b>; the rest go out automatically each day.</> : null}
    </p>
  );
}

/** Live "will this land in the inbox?" check for the email being written. */
export function InboxCheck({ subject, html, text, purpose, audience }: { subject: string; html: string; text?: string; purpose: 'marketing' | 'service'; audience?: number }) {
  const [input, setInput] = useState({ subject, html, text, purpose, audience });
  useEffect(() => { const t = setTimeout(() => setInput({ subject, html, text, purpose, audience }), 700); return () => clearTimeout(t); }, [subject, html, text, purpose, audience]);
  const q = useQuery({
    queryKey: ['inbox-check', input], enabled: !!input.subject.trim() || !!input.text?.trim(), retry: false,
    queryFn: () => api.post<InboxCheckResult>('/email/deliverability/check', { subject: input.subject, html: input.html, text: input.text, purpose: input.purpose, audienceSize: input.audience || undefined }),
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

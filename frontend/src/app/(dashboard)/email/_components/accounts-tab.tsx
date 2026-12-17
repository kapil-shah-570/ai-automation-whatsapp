'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, NotConfiguredBanner, PageLoader, StatusBadge } from '@/components/ui';
import { StatCard } from '@/components/shared/stat-card';
import { api } from '@/lib/api-client';
import { formatPercent, titleCase } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import type { EmailAccount } from '@/types/api';
import { CapacityLine, DomainChecks, type SenderReport } from '@/components/email/deliverability';

const copy = (v: string) => { navigator.clipboard.writeText(v); toast.success('Copied'); };

export function AccountsTab() {
  const q = useQuery({ queryKey: ['email-accounts'], queryFn: () => api.get<EmailAccount[]>('/email/accounts') });
  const health = useQuery({ queryKey: ['email-deliverability'], queryFn: () => api.get<SenderReport[]>('/email/deliverability') });
  const stats = useQuery({ queryKey: ['email-analytics'], queryFn: () => api.get<{ sent: number; delivered: number; opened: number; openRateEstimated: number; failed: number; blocked: number }>('/email/analytics') });
  if (q.isLoading) return <PageLoader />;
  return (
    <div className="space-y-6">
      {!q.data?.some((a) => a.status === 'connected') && (
        <NotConfiguredBanner title="No email sender connected" action={<Link href="/integrations"><Button size="sm">Go to Connections</Button></Link>}>
          Connect SMTP, Gmail, Resend or Amazon SES to send email. Messages are only marked as sent after the provider accepts them.
        </NotConfiguredBanner>
      )}
      {stats.data && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <StatCard label="Sent (30d)" value={stats.data.sent} /><StatCard label="Delivered" value={stats.data.delivered} hint="needs provider webhooks" />
          <StatCard label="Opened" value={stats.data.opened} hint={`${formatPercent(stats.data.openRateEstimated)} estimated`} /><StatCard label="Failed" value={stats.data.failed} /><StatCard label="Blocked by policy" value={stats.data.blocked} />
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {q.data?.map((a) => (
          <Card key={a.id}>
            <CardHeader title={a.fromEmail ?? a.accountKey} description={`${titleCase(a.provider)} · account "${a.accountKey}"`} actions={<StatusBadge status={a.status} />} />
            <CardBody className="space-y-3 text-sm">
              {a.lastError && <p className="text-xs text-red-600">{a.lastError}</p>}
              {(() => {
                const h = health.data?.find((x) => x.provider === a.provider && x.accountKey === a.accountKey);
                if (!h) return health.isLoading ? <p className="text-xs text-muted">Checking domain…</p> : null;
                return (
                  <div className="space-y-2 rounded-lg border border-default p-3">
                    <p className="text-xs font-semibold">Inbox readiness for {h.domain.domain}</p>
                    <DomainChecks report={h.domain} />
                    <CapacityLine capacity={h.capacity} />
                  </div>
                );
              })()}
              {a.webhookUrl ? (
                <Field label={a.provider === 'ses' ? 'SNS subscription endpoint (HTTPS)' : 'Webhook endpoint'} hint={a.provider === 'ses' ? 'Subscribe it to the SNS topic used by your configuration set. The subscription is confirmed automatically after signature verification.' : 'Add it in Resend → Webhooks and paste the signing secret into the integration.'}>
                  <div className="flex gap-2"><Input readOnly value={a.webhookUrl} /><Button variant="outline" size="icon" onClick={() => copy(a.webhookUrl!)} aria-label="Copy webhook URL"><Copy className="h-4 w-4" /></Button></div>
                </Field>
              ) : <p className="text-xs text-muted">{a.provider === 'smtp' || a.provider === 'gmail' ? 'This provider has no delivery webhooks, so status stops at “sent”. Bounces arrive as replies in the mailbox.' : ''}</p>}
            </CardBody>
          </Card>
        ))}
      </div>
      <Card><CardHeader title="Compliance built in" /><CardBody><ul className="grid gap-2 text-sm text-muted sm:grid-cols-2">
        <li>• Every email includes List-Unsubscribe and one-click unsubscribe headers.</li>
        <li>• Marketing emails need opt-in consent and get an unsubscribe footer automatically.</li>
        <li>• Hard bounces and spam complaints add the address to the suppression list.</li>
        <li>• Open rates are estimates, because image proxies and privacy features affect tracking.</li>
        <li>• New senders can warm up: start at 50 a day and grow automatically (Connections → More options).</li>
        <li>• Campaigns pause themselves if bounces pass 5% or spam reports pass 0.3%.</li>
      </ul></CardBody></Card>
    </div>
  );
}

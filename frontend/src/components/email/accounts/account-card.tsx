'use client';
import { Card, CardBody, CardHeader, StatusBadge } from '@/components/ui';
import { titleCase } from '@/lib/utils';
import type { EmailAccount } from '@/types/api';
import { CapacityLine, DomainChecks, type SenderReport } from '../deliverability';
import { ProviderDelivery } from '../providers';

/** One connected sender: its status, inbox readiness of its domain, and how delivery updates arrive. */
export function AccountCard({ account: a, health, healthLoading }: { account: EmailAccount; health?: SenderReport; healthLoading: boolean }) {
  return (
    <Card>
      <CardHeader title={a.fromEmail ?? a.accountKey} description={`${titleCase(a.provider)} · account "${a.accountKey}"`} actions={<StatusBadge status={a.status} />} />
      <CardBody className="space-y-3 text-sm">
        {a.lastError && <p className="text-xs text-red-600">{a.lastError}</p>}
        {health ? (
          <div className="space-y-2 rounded-lg border border-default p-3">
            <p className="text-xs font-semibold">Inbox readiness for {health.domain.domain}</p>
            <DomainChecks report={health.domain} />
            <CapacityLine capacity={health.capacity} />
          </div>
        ) : healthLoading ? <p className="text-xs text-muted">Checking domain…</p> : null}
        <ProviderDelivery account={a} />
      </CardBody>
    </Card>
  );
}

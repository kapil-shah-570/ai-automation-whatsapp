'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Button, NotConfiguredBanner, PageLoader } from '@/components/ui';
import { api } from '@/lib/api-client';
import type { EmailAccount } from '@/types/api';
import type { SenderReport } from '../deliverability';
import { AccountCard } from './account-card';
import { ComplianceCard } from './compliance-card';
import { EmailStats } from './email-stats';

export function AccountsTab() {
  const q = useQuery({ queryKey: ['email-accounts'], queryFn: () => api.get<EmailAccount[]>('/email/accounts') });
  const health = useQuery({ queryKey: ['email-deliverability'], queryFn: () => api.get<SenderReport[]>('/email/deliverability') });
  if (q.isLoading) return <PageLoader />;
  return (
    <div className="space-y-6">
      {!q.data?.some((a) => a.status === 'connected') && (
        <NotConfiguredBanner title="No email sender connected" action={<Link href="/integrations"><Button size="sm">Go to Connections</Button></Link>}>
          Connect Gmail, cPanel or any other mailbox, or Resend or Amazon SES, to send email. Messages are only marked as sent after the provider accepts them.
        </NotConfiguredBanner>
      )}
      <EmailStats />
      <div className="grid gap-4 md:grid-cols-2">
        {q.data?.map((a) => (
          <AccountCard key={a.id} account={a} health={health.data?.find((x) => x.provider === a.provider && x.accountKey === a.accountKey)} healthLoading={health.isLoading} />
        ))}
      </div>
      <ComplianceCard />
    </div>
  );
}

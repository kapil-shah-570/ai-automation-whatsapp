'use client';
import Link from 'next/link';
import { Card, CardBody, CardHeader, StatusBadge } from '@/components/ui';
import { PLATFORM_LABEL } from '@/components/social/composer';
import { formatDate } from '@/lib/utils';
import type { SocialAccount } from '@/types/api';

const expiresSoon = (d: string) => new Date(d).getTime() - Date.now() < 7 * 86400_000;

export function AccountsTab({ accounts }: { accounts: SocialAccount[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {accounts.map((a) => <Card key={`${a.provider}:${a.accountKey}`}><CardHeader title={a.label} description={PLATFORM_LABEL[a.provider]} actions={<StatusBadge status={a.status} />} /><CardBody className="space-y-1 text-xs text-muted">
        {a.tokenExpiresAt && <p className={expiresSoon(a.tokenExpiresAt) ? 'text-red-600' : ''}>Token expires {formatDate(a.tokenExpiresAt)}</p>}
        {a.lastError && <p className="text-red-600">{a.lastError}</p>}
        <Link href="/integrations" className="text-brand-600 underline">Manage connection</Link>
      </CardBody></Card>)}
      {!accounts.length && <p className="text-sm text-muted">No accounts connected.</p>}
    </div>
  );
}

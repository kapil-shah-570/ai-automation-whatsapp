'use client';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { Customer } from '@/types/api';
import { AddressBadge } from './address-badge';
import { FixAddressButton } from './fix-address-button';
import { HEALTH_KEY, addressOf } from './health-api';

/** On a contact's page: does the address work, why, and check it again. */
export function ContactEmailCheck({ customer: c, canWrite }: { customer: Customer; canWrite: boolean }) {
  const check = useMutationToast(() => api.post(`/email/health/check/${c._id}`), { success: 'Address checked', invalidate: [['customer', c._id], ['customers'], HEALTH_KEY] });
  return (
    <div className="space-y-2 rounded-lg bg-surface-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AddressBadge check={c.emailCheck} />
        {canWrite && <Button size="sm" variant="ghost" loading={check.isPending} onClick={() => check.mutate(undefined)}><RefreshCw className="h-3.5 w-3.5" /> Check email</Button>}
      </div>
      <p className="text-xs text-muted">{c.emailCheck?.reason ?? addressOf(c.emailCheck).help}</p>
      {canWrite && c.emailCheck?.suggestion && <FixAddressButton customerId={c._id} suggestion={c.emailCheck.suggestion} />}
    </div>
  );
}

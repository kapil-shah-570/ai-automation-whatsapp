'use client';
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, Card, CardBody, CardHeader } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatNumber } from '@/lib/utils';
import { ADDRESS, HEALTH_KEY, type EmailHealth } from './health-api';
import { ChoiceCard } from './choice-card';
import { ContactAddresses } from './contact-addresses';

const KINDS = ['verified', 'ok', 'risky', 'bad', 'unchecked'] as const;

/** How many contacts have a working address, and who does not. */
export function ContactsHealth({ contacts }: { contacts: EmailHealth['contacts'] }) {
  const can = usePermission();
  const [open, setOpen] = useState<(typeof KINDS)[number]>('bad');
  const check = useMutationToast(() => api.post('/email/health/check', { again: true }), { success: 'Checking your contacts. Nothing is sent to them.', invalidate: [HEALTH_KEY, ['contact-addresses']] });
  return (
    <Card>
      <CardHeader title="Your contacts' email addresses" description="New contacts are checked by themselves. Checking sends nothing to anyone."
        actions={can('customers:write') && <Button size="sm" variant="outline" loading={check.isPending} onClick={() => check.mutate(undefined)}><RefreshCw className="h-4 w-4" /> Check all now</Button>} />
      <CardBody className="space-y-4">
        {contacts.waiting > 0 && <p className="text-sm text-muted" role="status">{formatNumber(contacts.waiting)} waiting to be checked…</p>}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {KINDS.map((k) => <ChoiceCard key={k} {...ADDRESS[k]} value={contacts[k]} active={open === k} onClick={() => setOpen(k)} />)}
        </div>
        <ContactAddresses key={open} status={open} canWrite={can('customers:write')} />
      </CardBody>
    </Card>
  );
}

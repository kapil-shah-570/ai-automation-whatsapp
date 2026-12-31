'use client';
import { useState } from 'react';
import { Card, CardBody, CardHeader, Select } from '@/components/ui';
import { MessageList } from '@/components/messages';
import type { EmailHealth } from './health-api';
import { ChoiceCard } from './choice-card';

/** What happened to the emails of the last days: arrived, not confirmed, came back, skipped. */
export function DeliveryResults({ delivery: d, days, setDays }: { delivery: EmailHealth['delivery']; days: number; setDays: (d: number) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const kinds = [
    { key: 'arrived', label: 'Arrived', tone: 'green', value: d.arrived, status: 'arrived', help: d.opened ? `${d.opened} of them opened` : 'Confirmed received' },
    { key: 'sent', label: 'Sent, not confirmed', tone: 'blue', value: d.sent, status: 'sent', help: 'Went out and no error came back' },
    { key: 'returned', label: 'Came back', tone: 'red', value: d.returned, status: 'returned', help: 'Bounced: the address does not work' },
    { key: 'failed', label: 'Could not send', tone: 'red', value: d.failed, status: 'not_sent', help: 'A problem with sending, not the address' },
    { key: 'skipped', label: 'Skipped', tone: 'yellow', value: d.skipped, status: 'blocked', help: `${d.skippedBad} for a bad address, the rest for consent or limits` },
    { key: 'waiting', label: 'Waiting', tone: 'gray', value: d.waiting, status: 'pending', help: 'In line to go out' },
  ] as const;
  const chosen = kinds.find((k) => k.key === open);
  return (
    <Card>
      <CardHeader title="Did your emails arrive?" description="Press a number to see each email and the reason."
        actions={<Select className="w-36" aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={365}>Last year</option></Select>} />
      <CardBody className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          {kinds.map((k) => <ChoiceCard key={k.key} label={k.label} tone={k.tone} value={k.value} help={k.help} active={open === k.key} onClick={() => setOpen(open === k.key ? null : k.key)} />)}
        </div>
        {chosen && <MessageList key={`${chosen.key}-${days}`} channel="email" initial={{ status: chosen.status, direction: 'outbound', days }} />}
      </CardBody>
    </Card>
  );
}

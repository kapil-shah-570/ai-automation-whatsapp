'use client';
import { Card, CardBody } from '@/components/ui';
import { useAuthStore } from '@/stores/auth-store';
import type { Channel } from '../_lib/send-utils';
import { TestSendRow } from './test-send-row';

interface Props { channels: Channel[]; payloads: Partial<Record<Channel, Record<string, unknown> | null>> }

/** "Send a test to me" before sending to everyone. */
export function TestSendBox({ channels, payloads }: Props) {
  const me = useAuthStore((s) => s.me);
  return (
    <Card>
      <CardBody className="space-y-3">
        <div>
          <p className="text-sm font-semibold">Send a test to me</p>
          <p className="text-xs text-muted">See exactly what customers will get before sending to everyone. Your number or email is saved as a contact tagged <i>test-contact</i>.</p>
        </div>
        {channels.map((c) => <TestSendRow key={c} channel={c} defaultTo={c === 'email' ? me?.user.email : ''} payload={payloads[c] ?? null} />)}
      </CardBody>
    </Card>
  );
}

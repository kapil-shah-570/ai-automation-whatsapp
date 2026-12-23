'use client';
import { Badge, Card, CardBody, CardHeader, StatusBadge } from '@/components/ui';
import type { WaStatus } from '../_lib/utils';
import { WebhookConfigCard } from '@/components/whatsapp/webhook-config-card';

export function SetupTab({ s }: { s: WaStatus }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Phone number" actions={<StatusBadge status={s.status} />} />
        <CardBody className="space-y-2 text-sm">
          {s.config ? <>
            <p><span className="text-muted">Display number:</span> {s.config.verified?.displayPhone ?? '—'}</p>
            <p><span className="text-muted">Verified name:</span> {s.config.verified?.verifiedName ?? '—'}</p>
            <p><span className="text-muted">Quality rating:</span> {s.config.verified?.qualityRating ? <Badge tone={s.config.verified.qualityRating === 'GREEN' ? 'green' : s.config.verified.qualityRating === 'YELLOW' ? 'yellow' : 'red'}>{s.config.verified.qualityRating}</Badge> : '—'}</p>
            <p><span className="text-muted">Messaging limit tier:</span> {s.config.verified?.messagingLimitTier ?? '—'}</p>
            <p><span className="text-muted">Phone number ID:</span> {s.config.phoneNumberId}</p>
            <p><span className="text-muted">WABA ID:</span> {s.config.wabaId}</p>
          </> : <p className="text-muted">Not configured.</p>}
        </CardBody>
      </Card>
      <WebhookConfigCard />
      <Card className="lg:col-span-2">
        <CardHeader title="Messaging policy enforced by the platform" />
        <CardBody>
          <ul className="grid gap-2 text-sm text-muted sm:grid-cols-2">
            <li>• Free-form messages only within 24 hours of the customer’s last message; otherwise an approved template is required.</li>
            <li>• Marketing (campaigns/workflows) requires explicit WhatsApp opt-in and respects weekly frequency limits.</li>
            <li>• Customers who reply STOP / UNSUBSCRIBE are opted out automatically; START re-subscribes.</li>
            <li>• Opt-out is re-checked at send time; blocked sends are logged with the reason.</li>
          </ul>
        </CardBody>
      </Card>
    </div>
  );
}

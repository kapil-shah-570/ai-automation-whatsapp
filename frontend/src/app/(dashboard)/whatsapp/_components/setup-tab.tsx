'use client';
import { Copy } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, StatusBadge } from '@/components/ui';
import { toast } from '@/stores/toast-store';
import type { WaStatus } from '../_lib/utils';

const copy = (v: string) => { navigator.clipboard.writeText(v); toast.success('Copied'); };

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
      <Card>
        <CardHeader title="Webhook configuration" description="In your Meta app → WhatsApp → Configuration, set these and subscribe to the “messages” field." />
        <CardBody className="space-y-4">
          <Field label="Callback URL"><div className="flex gap-2"><Input readOnly value={s.webhook.url} /><Button variant="outline" size="icon" onClick={() => copy(s.webhook.url)} aria-label="Copy URL"><Copy className="h-4 w-4" /></Button></div></Field>
          <Field label="Verify token"><div className="flex gap-2"><Input readOnly value={s.webhook.verifyToken ?? 'Connect WhatsApp first'} /><Button variant="outline" size="icon" disabled={!s.webhook.verifyToken} onClick={() => copy(s.webhook.verifyToken!)} aria-label="Copy token"><Copy className="h-4 w-4" /></Button></div></Field>
          <p className="text-xs text-muted">Incoming webhooks are verified with the X-Hub-Signature-256 HMAC using your app secret {s.webhook.platformSecretConfigured ? '(platform secret configured)' : '(set it on the integration)'}. Unsigned requests are rejected. The callback URL must be publicly reachable over HTTPS.</p>
        </CardBody>
      </Card>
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

'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Copy, Eye, Link2, RefreshCw, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ConfirmDialog, Field, Input, PageLoader } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatDateTime } from '@/lib/utils';
import { toast } from '@/stores/toast-store';

export interface WebhookInfo {
  connected: boolean; callbackUrl: string; callbackUrlPublic: boolean; verifyTokenMasked: string | null; platformTokenConfigured: boolean; appSecretSaved: boolean;
  verifiedAt: string | null; verifiedWith: 'organization' | 'platform' | null; lastReceivedAt: string | null; lastEventType: string | null; received: number;
  lastErrorAt: string | null; lastError: string | null; errors: { action: string; message?: string; at: string }[];
}

const copyText = async (v: string, what: string) => { await navigator.clipboard.writeText(v); toast.success(`${what} copied`); };

/** Everything needed to connect the WhatsApp webhook in Meta, and whether it is working. */
export function WebhookConfigCard() {
  const q = useQuery({ queryKey: ['wa-webhook'], queryFn: () => api.get<WebhookInfo>('/whatsapp/webhook'), refetchInterval: 15_000 });
  const [confirmRegen, setConfirmRegen] = useState(false);
  const regen = useMutationToast(() => api.post('/whatsapp/webhook/token'), {
    success: 'New verify token created. Paste it into Meta and press “Verify and save” again.', invalidate: [['wa-webhook'], ['wa-status']], onSuccess: () => setConfirmRegen(false),
  });
  const [otherUrl, setOtherUrl] = useState<string | null>(null); // the Meta app already sends its events somewhere else
  const connect = useMutationToast((replace: boolean) => api.post<{ connected: boolean; otherUrl?: string }>('/whatsapp/webhook/connect', { replace }), {
    invalidate: [['wa-webhook'], ['wa-status']],
    onSuccess: (d) => { setOtherUrl(d.connected ? null : d.otherUrl ?? null); if (d.connected) toast.success('Webhook connected', 'Send a WhatsApp message to your business number to test it.'); },
  });
  const reveal = useMutationToast(() => api.post<{ verifyToken: string }>('/whatsapp/webhook/token/reveal'), { onSuccess: (d) => copyText(d.verifyToken, 'Verify token') });
  if (q.isLoading) return <PageLoader />;
  const w = q.data;
  if (!w) return null;
  return (
    <Card>
      <CardHeader title="Webhook configuration" description="Lets WhatsApp send customer messages and delivery updates to this app. Press “Connect automatically”, or set it by hand in Meta → your app → WhatsApp → Configuration." />
      <CardBody className="space-y-5">
        {!w.connected && <p className="rounded-lg bg-surface-2 p-3 text-sm">Connect WhatsApp on the <Link href="/integrations" className="underline">Connections</Link> page first.</p>}

        <Button disabled={!w.connected || !w.callbackUrlPublic || !w.appSecretSaved} loading={connect.isPending} onClick={() => connect.mutate(false)}><Link2 className="h-4 w-4" /> Connect automatically</Button>

        <Field label="Callback URL">
          <div className="flex gap-2"><Input readOnly value={w.callbackUrl} /><Button variant="outline" onClick={() => copyText(w.callbackUrl, 'Callback URL')}><Copy className="h-4 w-4" /> Copy</Button></div>
        </Field>
        {!w.callbackUrlPublic && (
          <p className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Meta cannot reach this address: it must be a public <b>https://</b> address, not localhost. Set <code>API_PUBLIC_URL</code> in the backend .env to your live domain (or a tunnel such as cloudflared / ngrok while testing) and restart the backend.</span>
          </p>
        )}

        <Field label="Verify token" hint="Paste it into Meta's “Verify token” box. Copying the full token is recorded in the audit log.">
          <div className="flex flex-wrap gap-2">
            <Input className="min-w-0 flex-1" readOnly value={w.verifyTokenMasked ?? 'No token yet'} />
            <Button variant="outline" disabled={!w.verifyTokenMasked} loading={reveal.isPending} onClick={() => reveal.mutate(undefined)}><Eye className="h-4 w-4" /> Copy token</Button>
            <Button variant="outline" disabled={!w.connected} onClick={() => (w.verifyTokenMasked ? setConfirmRegen(true) : regen.mutate(undefined))} loading={regen.isPending}>
              <RefreshCw className="h-4 w-4" /> {w.verifyTokenMasked ? 'Regenerate' : 'Generate'}
            </Button>
          </div>
        </Field>

        <div className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-lg border border-default p-3">
            <p className="text-xs text-muted">Verification</p>
            {w.verifiedAt ? <p className="mt-1 flex items-center gap-1.5 font-medium text-green-700 dark:text-green-400"><CheckCircle2 className="h-4 w-4" /> Verified</p> : <p className="mt-1 flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400"><XCircle className="h-4 w-4" /> Not verified yet</p>}
            <p className="mt-0.5 text-xs text-muted">{w.verifiedAt ? `${formatDateTime(w.verifiedAt)}${w.verifiedWith === 'platform' ? ' (platform token)' : ''}` : 'Press “Verify and save” in Meta.'}</p>
          </div>
          <div className="rounded-lg border border-default p-3">
            <p className="text-xs text-muted">Last webhook received</p>
            <p className="mt-1 font-medium">{w.lastReceivedAt ? formatDateTime(w.lastReceivedAt) : 'Never'}</p>
            <p className="mt-0.5 text-xs text-muted">{w.lastReceivedAt ? `${w.received} received · last: ${w.lastEventType}` : 'Send a WhatsApp message to your business number to test.'}</p>
          </div>
          <div className="rounded-lg border border-default p-3">
            <p className="text-xs text-muted">App secret (signature check)</p>
            <p className="mt-1 font-medium">{w.appSecretSaved ? <Badge tone="green">Saved</Badge> : <Badge tone="red">Missing</Badge>}</p>
            <p className="mt-0.5 text-xs text-muted">{w.appSecretSaved ? 'Every webhook is checked with X-Hub-Signature-256.' : 'Add the Meta App Secret on Connections, or webhooks are rejected.'}</p>
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium">In Meta, subscribe to these webhook fields</p>
          <div className="flex flex-wrap gap-2 text-xs"><Badge tone="blue">messages</Badge><Badge tone="blue">message_template_status_update</Badge></div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium">Webhook errors</p>
          {w.errors.length ? (
            <ul className="max-h-60 divide-y divide-[var(--border)] overflow-y-auto rounded-lg border border-default text-xs">
              {w.errors.map((e, i) => (
                <li key={i} className="space-y-0.5 p-2.5"><p className="text-muted">{formatDateTime(e.at)} · {e.action.replace('webhook.', '').replace('_', ' ')}</p><p className="text-red-700 dark:text-red-400">{e.message}</p></li>
              ))}
            </ul>
          ) : <p className="text-xs text-muted">No errors.</p>}
        </div>
      </CardBody>
      <ConfirmDialog open={!!otherUrl} onClose={() => setOtherUrl(null)} onConfirm={() => connect.mutate(true)} danger loading={connect.isPending}
        title="Replace the current webhook?" confirmLabel="Replace"
        message={`Your Meta app sends WhatsApp events to ${otherUrl}. If you replace it, that address stops receiving them and this app receives them instead.`} />
      <ConfirmDialog open={confirmRegen} onClose={() => setConfirmRegen(false)} onConfirm={() => regen.mutate(undefined)} danger loading={regen.isPending}
        title="Regenerate the verify token?" confirmLabel="Regenerate"
        message="The old token stops working. Paste the new one into Meta and press “Verify and save” again. Messages keep arriving meanwhile (verification only happens when you save in Meta)." />
    </Card>
  );
}

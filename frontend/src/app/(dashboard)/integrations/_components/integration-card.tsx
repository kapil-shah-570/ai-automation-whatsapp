'use client';
import { CheckCircle2, Plug, RefreshCw, Unplug, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody } from '@/components/ui';
import { formatDateTime, timeAgo } from '@/lib/utils';
import type { Integration, IntegrationCatalogItem } from '@/types/api';

/** One service (e.g. "Any email account") with its connected accounts and actions. */
export function IntegrationCard({ def, accounts, onConnect, onEdit, onTest, onDisconnect, testingId }: {
  def: IntegrationCatalogItem; accounts: Integration[]; testingId?: string;
  onConnect: (preset?: string) => void; onEdit: (i: Integration) => void; onTest: (i: Integration) => void; onDisconnect: (i: Integration) => void;
}) {
  const ok = accounts.some((a) => a.status === 'connected');
  return (
    <Card className="flex flex-col">
      <CardBody className="flex-1 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="flex flex-wrap items-center gap-2 font-semibold">{def.label}{def.badge && <Badge tone="blue">{def.badge}</Badge>}</p>
            <p className="mt-1 text-sm text-muted">{def.description}</p>
          </div>
          {accounts.length ? (ok ? <Badge tone="green">Connected</Badge> : <Badge tone="red">Needs attention</Badge>) : <Badge>Not connected</Badge>}
        </div>
        {def.presets.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {def.presets.slice(0, 7).map((p) => (
              <button key={p.key} type="button" onClick={() => onConnect(p.key)} className="rounded-full border border-default px-2.5 py-1 text-xs hover:border-brand-400 hover:text-brand-600">{p.label}</button>
            ))}
            <button type="button" onClick={() => onConnect('other')} className="rounded-full border border-default px-2.5 py-1 text-xs hover:border-brand-400 hover:text-brand-600">Any other…</button>
          </div>
        )}
        {accounts.map((i) => (
          <div key={i.id} className="rounded-lg bg-surface-2 p-3 text-xs">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              {i.status === 'connected' ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <XCircle className="h-4 w-4 text-red-600" />}
              {i.accountKey === 'default' ? (i.label ?? def.label) : i.accountKey}
            </p>
            {i.lastError && <p className="mt-1 text-red-600">{i.lastError}</p>}
            <p className="mt-1 text-muted">Checked {timeAgo(i.lastTestedAt)}{i.tokenExpiresAt ? ` · access expires ${formatDateTime(i.tokenExpiresAt)}` : ''}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              <Button size="sm" variant="outline" onClick={() => onTest(i)} loading={testingId === i.id}><RefreshCw className="h-3 w-3" /> Check</Button>
              <Button size="sm" variant="outline" onClick={() => onEdit(i)}>Edit</Button>
              <Button size="sm" variant="ghost" onClick={() => onDisconnect(i)}><Unplug className="h-3 w-3" /> Disconnect</Button>
            </div>
          </div>
        ))}
      </CardBody>
      {(!accounts.length || def.multiAccount) && (
        <div className="border-t border-default px-5 py-3">
          <Button size="sm" variant={accounts.length ? 'outline' : 'primary'} onClick={() => onConnect()}><Plug className="h-3.5 w-3.5" /> {accounts.length ? 'Add another' : 'Connect'}</Button>
        </div>
      )}
    </Card>
  );
}

'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Check, Minus } from 'lucide-react';
import { SearchInput } from '@/components/shared/search-input';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Card, Modal, Select, StatusBadge } from '@/components/ui';
import { SignupDecision } from '@/features/admin/components/signup-decision';
import { ActivityFeed } from '@/features/admin/components/activity-feed';
import type { Signup } from '@/features/admin/lib/types';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, formatNumber, timeAgo } from '@/lib/utils';
import type { PageMeta } from '@/types/api';

const METHODS: Record<string, string> = { email: 'Email code', google: 'Google', invitation: 'Invitation', setup: 'Server setup', unknown: 'Older account' };
const STEPS: { key: keyof Signup['did']; label: string }[] = [
  { key: 'connections', label: 'Connected a channel' },
  { key: 'contacts', label: 'Added contacts' },
  { key: 'messages', label: 'Sent a message' },
  { key: 'campaigns', label: 'Launched a bulk send' },
];

/** The main steps of using the product: a tick and count when done, a dash when not yet. */
const Steps = ({ did }: { did: Signup['did'] }) => (
  <ul className="space-y-0.5 text-xs">
    {STEPS.map(({ key, label }) => (
      <li key={key} className={`flex items-center gap-1.5 whitespace-nowrap ${did[key] ? '' : 'text-muted'}`}>
        {did[key] ? <Check className="h-3.5 w-3.5 text-green-600" aria-hidden /> : <Minus className="h-3.5 w-3.5" aria-hidden />}
        {label}{did[key] ? ` (${formatNumber(did[key])})` : <span className="sr-only">: not yet</span>}
      </li>
    ))}
  </ul>
);

export function SignupsView() {
  const list = usePagedList<Signup>('admin-signups', '/admin/signups', {}, 25);
  const [open, setOpen] = useState<Signup | null>(null);
  const meta = list.meta as (PageMeta & { last24h?: number; last7d?: number; pending?: number }) | undefined;

  const columns: Column<Signup>[] = [
    { key: 'person', header: 'Person', cell: (s) => <div><Link href={`/users/${s.id}`} className="font-medium hover:underline">{s.fullName}</Link><p className="text-xs text-muted">{s.email}</p>{s.phone && <p className="text-xs text-muted">{s.phone}</p>}</div> },
    { key: 'org', header: 'Organization', cell: (s) => s.organization },
    { key: 'how', header: 'Signed up', cell: (s) => (
      <div className="space-y-1">
        <p className="whitespace-nowrap">{formatDateTime(s.createdAt)}</p>
        <div className="flex flex-wrap gap-1">
          <Badge tone={s.method === 'google' ? 'blue' : 'gray'}>{METHODS[s.method ?? 'unknown']}</Badge>
          {s.googleLinked && s.method !== 'google' && <Badge tone="blue">Google linked</Badge>}
          {!s.emailVerified && <Badge tone="yellow">Email not verified</Badge>}
          {s.status !== 'active' && <StatusBadge status={s.status} />}
        </div>
        {s.decidedAt && <p className="text-xs text-muted">{s.status === 'rejected' ? 'Rejected' : 'Accepted'} {formatDateTime(s.decidedAt)}{s.decidedBy && ` by ${s.decidedBy}`}</p>}
      </div>
    ) },
    { key: 'seen', header: 'Last seen', cell: (s) => <div className="whitespace-nowrap"><p>{s.online ? <span className="font-medium text-green-600">Online now</span> : s.lastSeenAt ? timeAgo(s.lastSeenAt) : 'Never'}</p><p className="text-xs tabular-nums text-muted">Actions: {formatNumber(s.did.actions)}</p><p className="text-xs tabular-nums text-muted">Pages opened: {formatNumber(s.did.pages)}</p></div> },
    { key: 'did', header: 'Done so far', cell: (s) => <Steps did={s.did} /> },
    { key: 'open', header: '', className: 'text-right', cell: (s) => (
      <div className="flex flex-col items-end gap-2">
        {(s.status === 'pending' || s.status === 'rejected') && <SignupDecision signup={s} />}
        <button type="button" onClick={() => setOpen(s)} className="text-sm font-medium whitespace-nowrap text-brand-600 hover:underline">Activity</button>
      </div>
    ) },
  ];

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-default p-4">
        <div className="w-64"><SearchInput value={String(list.params.search ?? '')} onChange={(v) => list.set({ search: v || undefined })} placeholder="Name, email, phone, organization…" /></div>
        <div className="w-44"><Select aria-label="How they signed up" value={String(list.params.method ?? '')} onChange={(e) => list.set({ method: e.target.value || undefined })}>
          <option value="">Every method</option>
          {Object.entries(METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select></div>
        <div className="w-44"><Select aria-label="Status" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value || undefined })}>
          <option value="">Any status</option><option value="pending">Waiting for you{meta?.pending ? ` (${meta.pending})` : ''}</option><option value="active">Active</option><option value="rejected">Rejected</option><option value="disabled">Disabled</option>
        </Select></div>
        {meta && <span className="ml-auto text-sm text-muted">{formatNumber(meta.total)} accounts · {formatNumber(meta.last24h)} new in 24 h · {formatNumber(meta.last7d)} in 7 days</span>}
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(s) => s.id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} meta={list.meta} onPageChange={list.setPage}
        empty={<p className="p-6 text-center text-sm text-muted">No signups match.</p>} />
      <Modal open={!!open} onClose={() => setOpen(null)} size="lg" title={open?.fullName ?? ''} description={open ? `${open.email} · ${open.organization}` : undefined}>
        {open && <ActivityFeed key={open.id} userId={open.id} base="/admin/signups" />}
      </Modal>
    </Card>
  );
}

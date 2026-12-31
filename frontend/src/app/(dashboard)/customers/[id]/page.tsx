'use client';
import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Archive, Download, Mail, Pencil, Phone, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Badge, Button, Card, CardBody, CardHeader, ConfirmDialog, ErrorState, Modal, PageLoader, Select, StatusBadge } from '@/components/ui';
import { CustomerForm } from '../_components/customer-form';
import { ConsentBadge } from '../_components/consent-badge';
import { CustomerTasks } from './_components/customer-tasks';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api, errorMessage } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDate, formatDateTime, timeAgo } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import type { ConsentStatus, Customer } from '@/types/api';
import { ContactEmailCheck } from '@/components/email/health';
import { Timeline } from './_components/timeline';

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const can = usePermission();
  const q = useQuery({ queryKey: ['customer', id], queryFn: () => api.get<Customer>(`/customers/${id}`) });
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState<'archive' | 'delete' | null>(null);
  const inv = [['customer', id], ['customers'], ['timeline', id]];
  const update = useMutationToast((p: object) => api.patch<Customer>(`/customers/${id}`, p), { success: 'Customer saved', invalidate: inv, onSuccess: () => setEdit(false) });
  const consent = useMutationToast((p: { channel: string; status: ConsentStatus }) => api.patch(`/customers/${id}/consent`, p), { success: 'Consent updated', invalidate: inv });
  const archive = useMutationToast(() => (q.data?.archivedAt ? api.post(`/customers/${id}/restore`) : api.delete(`/customers/${id}`)), { success: q.data?.archivedAt ? 'Customer restored' : 'Customer archived', invalidate: inv, onSuccess: () => setConfirm(null) });
  const erase = useMutationToast(() => api.delete(`/customers/${id}?permanent=true`), { success: 'Customer permanently deleted', invalidate: [['customers']], onSuccess: () => router.replace('/customers') });
  const exportData = async () => {
    try {
      const data = await api.get(`/customers/${id}/data-export`);
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: `customer-${id}.json` }).click();
      URL.revokeObjectURL(url);
    } catch (e) { toast.error('Export failed', errorMessage(e)); }
  };

  if (q.isLoading) return <PageLoader />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const c = q.data;
  return (
    <>
      <PageHeader title={c.fullName} description={[c.companyName, c.country].filter(Boolean).join(' · ') || undefined} actions={<>
        {c.archivedAt && <Badge tone="yellow">Archived</Badge>}
        {can('customers:export') && <Button variant="outline" onClick={exportData}><Download className="h-4 w-4" /> Export data</Button>}
        {can('customers:write') && <Button variant="outline" onClick={() => setConfirm('archive')}><Archive className="h-4 w-4" /> {c.archivedAt ? 'Restore' : 'Archive'}</Button>}
        {can('customers:delete') && <Button variant="outline" onClick={() => setConfirm('delete')} aria-label="Delete permanently"><Trash2 className="h-4 w-4 text-red-600" /></Button>}
        {can('customers:write') && <Button onClick={() => setEdit(true)}><Pencil className="h-4 w-4" /> Edit</Button>}
      </>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Profile" actions={<StatusBadge status={c.leadStatus} />} />
            <CardBody className="space-y-3 text-sm">
              {c.phone && <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-muted" />{c.phone}</p>}
              {c.email && <p className="flex items-center gap-2"><Mail className="h-4 w-4 shrink-0 text-muted" /><span className="min-w-0 break-all">{c.email}</span></p>}
              {c.email && <ContactEmailCheck customer={c} canWrite={can('customers:write')} />}
              <dl className="grid grid-cols-3 gap-x-2 gap-y-2">
                {([['Owner', c.assignedTo?.fullName], ['Category', c.category], ['Source', c.source], ['City', c.address?.city], ['Language', c.preferredLanguage], ['Created', formatDate(c.createdAt)], ['Last activity', timeAgo(c.lastActivityAt)], ['Last contacted', timeAgo(c.lastContactedAt)]] as const).map(([k, v]) => (
                  <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="col-span-2">{v || '—'}</dd></div>
                ))}
                {Object.entries(c.customFields ?? {}).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="col-span-2">{String(v)}</dd></div>)}
              </dl>
              {!!c.tags.length && <div className="flex flex-wrap gap-1">{c.tags.map((t) => <Badge key={t}>{t}</Badge>)}</div>}
              {c.notes && <p className="rounded-lg bg-surface-2 p-3 whitespace-pre-wrap">{c.notes}</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Consent & preferences" description="Messages are only sent where consent and channel rules allow." />
            <CardBody className="space-y-3">
              {(['whatsapp', 'email', 'sms'] as const).map((ch) => (
                <div key={ch} className="flex items-center justify-between gap-2 text-sm">
                  <div><p className="font-medium capitalize">{ch}</p>{c.consent[ch]?.updatedAt && <p className="text-xs text-muted">{c.consent[ch].source} · {formatDateTime(c.consent[ch].updatedAt)}</p>}</div>
                  {can('customers:write') ? (
                    <Select className="w-32" aria-label={`${ch} consent`} value={c.consent[ch]?.status ?? 'unknown'} onChange={(e) => consent.mutate({ channel: ch, status: e.target.value as ConsentStatus })}>
                      <option value="opted_in">Opted in</option><option value="opted_out">Opted out</option><option value="unknown">Unknown</option>
                    </Select>
                  ) : <ConsentBadge status={c.consent[ch]?.status} />}
                </div>
              ))}
              {c.communicationPreferences?.doNotContact && <Badge tone="red">Do not contact</Badge>}
            </CardBody>
          </Card>
          <CustomerTasks customerId={id} />
        </div>
        <div className="lg:col-span-2"><Timeline customerId={id} canWrite={can('customers:write')} /></div>
      </div>

      <Modal open={edit} onClose={() => setEdit(false)} title="Edit customer" size="lg">
        {edit && <CustomerForm initial={c} onSubmit={(p) => update.mutate(p)} submitting={update.isPending} />}
      </Modal>
      <ConfirmDialog open={confirm === 'archive'} onClose={() => setConfirm(null)} onConfirm={() => archive.mutate(undefined)} loading={archive.isPending} title={c.archivedAt ? 'Restore customer?' : 'Archive customer?'} message={c.archivedAt ? 'The customer will appear in lists again.' : 'Archived customers are hidden from lists and campaigns but keep their history.'} />
      <ConfirmDialog open={confirm === 'delete'} onClose={() => setConfirm(null)} onConfirm={() => erase.mutate(undefined)} loading={erase.isPending} danger confirmLabel="Delete forever" title="Permanently delete customer?" message="This erases the customer and their entire timeline (right to erasure). It cannot be undone." />
    </>
  );
}

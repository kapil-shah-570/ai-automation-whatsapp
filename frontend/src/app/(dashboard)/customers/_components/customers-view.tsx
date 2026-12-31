'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download, Mail, MessageCircle, Plus, Settings2, Upload } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { SearchInput } from '@/components/shared/search-input';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, ConfirmDialog, Input, Modal, Select, StatusBadge } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { CustomerForm } from './customer-form';
import { ADDRESS_FILTERS, AddressBadge } from '@/components/email/health';
import { ConsentBadge } from './consent-badge';
import { CustomFieldsModal } from './custom-fields-modal';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api, downloadFile, errorMessage } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { timeAgo, titleCase, toQuery } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import { LEAD_STATUSES } from '@/constants/crm';
import type { Customer, Segment, User } from '@/types/api';

/** Which contacts to show: one imported file, those from no file, or everyone. */
export interface CustomersScope { title: string; importId?: string; segmentId?: string; tags?: string; backToFiles?: boolean }
interface Facets { tags: string[]; categories: string[]; sources: string[]; countries: string[] }

export function CustomersView({ scope }: { scope: CustomersScope }) {
  const router = useRouter();
  const can = usePermission();
  const list = usePagedList<Customer>('customers', '/customers', { sort: '-createdAt', importId: scope.importId, segmentId: scope.segmentId, tags: scope.tags });
  const facets = useQuery({ queryKey: ['customer-facets'], queryFn: () => api.get<Facets>('/customers/facets') });
  const segments = useQuery({ queryKey: ['segments', 'all'], queryFn: () => api.list<Segment>('/segments?limit=100') });
  const users = useQuery({ queryKey: ['users', 'all'], queryFn: () => api.get<User[]>('/users?limit=200') });
  const [selected, setSelected] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const [bulk, setBulk] = useState<{ action: string; value?: string } | null>(null);

  const create = useMutationToast((p: object) => api.post<Customer>('/customers', p), {
    success: 'Customer created', invalidate: [['customers'], ['customer-facets']],
    onSuccess: (c) => { setCreateOpen(false); router.push(`/customers/${c._id}`); },
  });
  const bulkMut = useMutationToast((b: object) => api.post<{ modified: number }>('/customers/bulk', b), {
    success: (d) => `${d.modified} customer(s) updated`, invalidate: [['customers'], ['customer-facets']],
    onSuccess: () => { setSelected([]); setBulk(null); },
  });
  const runBulk = () => {
    if (!bulk) return;
    const body: Record<string, unknown> = { ids: selected, action: bulk.action };
    if (bulk.action === 'add_tags' || bulk.action === 'remove_tags') body.tags = (bulk.value ?? '').split(',').map((t) => t.trim()).filter(Boolean);
    if (bulk.action === 'assign') body.assignedTo = bulk.value || null;
    if (bulk.action === 'set_status') body.leadStatus = bulk.value;
    bulkMut.mutate(body);
  };
  const exportCsv = async () => {
    const { page: _p, limit: _l, ...filters } = list.params;
    try { await downloadFile(`/customers/export${toQuery(filters)}`, `customers-${new Date().toISOString().slice(0, 10)}.csv`); }
    catch (e) { toast.error('Export failed', errorMessage(e)); }
  };

  const columns: Column<Customer>[] = [
    { key: 'fullName', header: 'Customer', sortable: true, cell: (c) => <div className="min-w-40"><p className="font-medium">{c.fullName}</p><p className="text-xs text-muted">{c.companyName}</p></div> },
    { key: 'contact', header: 'Contact', cell: (c) => <div className="text-xs"><p>{c.phone ?? '—'}</p><p className="text-muted">{c.email}</p>{c.email && <AddressBadge check={c.emailCheck} />}</div> },
    { key: 'leadStatus', header: 'Status', sortable: true, cell: (c) => <StatusBadge status={c.leadStatus} /> },
    { key: 'tags', header: 'Tags', cell: (c) => <div className="flex max-w-48 flex-wrap gap-1">{c.tags.slice(0, 3).map((t) => <Badge key={t}>{t}</Badge>)}{c.tags.length > 3 && <Badge>+{c.tags.length - 3}</Badge>}</div> },
    { key: 'consent', header: 'Consent', cell: (c) => <div className="flex flex-col gap-1"><ConsentBadge label="WA" status={c.consent?.whatsapp?.status} /><ConsentBadge label="Email" status={c.consent?.email?.status} /></div> },
    { key: 'assignedTo', header: 'Owner', cell: (c) => c.assignedTo?.fullName ?? <span className="text-muted">—</span> },
    { key: 'lastActivityAt', header: 'Last activity', sortable: true, cell: (c) => <span className="text-xs whitespace-nowrap text-muted">{timeAgo(c.lastActivityAt)}</span> },
  ];

  return (
    <RequirePermission permission="customers:read">
      {scope.backToFiles && <Link href="/customers" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-default"><ArrowLeft className="h-4 w-4" /> All Excel and CSV files</Link>}
      <PageHeader title={scope.title} description={scope.importId && scope.importId !== 'none' ? 'Only the contacts from this file.' : 'Every contact, their consent, and their history.'} actions={<>
        {scope.importId && scope.importId !== 'none' && can('campaigns:write') && <>
          <Link href={`/send/whatsapp?file=${scope.importId}`}><Button variant="outline"><MessageCircle className="h-4 w-4" /> Send WhatsApp</Button></Link>
          <Link href={`/send/email?file=${scope.importId}`}><Button variant="outline"><Mail className="h-4 w-4" /> Send email</Button></Link>
        </>}
        {can('settings:manage') && <Button variant="outline" onClick={() => setFieldsOpen(true)}><Settings2 className="h-4 w-4" /> Custom fields</Button>}
        {can('customers:export') && <Button variant="outline" onClick={exportCsv}><Download className="h-4 w-4" /> Export</Button>}
        {can('imports:manage') && <Link href="/imports"><Button variant="outline"><Upload className="h-4 w-4" /> Import</Button></Link>}
        {can('customers:write') && <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Add customer</Button>}
      </>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-default p-4 max-sm:[&>select]:w-[calc(50%-0.375rem)]">
          <SearchInput value={String(list.params.search ?? '')} onChange={(search) => list.set({ search })} placeholder="Search name, phone, email, company" />
          <Select className="w-36" aria-label="Lead status" value={String(list.params.leadStatus ?? '')} onChange={(e) => list.set({ leadStatus: e.target.value })}>
            <option value="">All statuses</option>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
          </Select>
          <Select className="w-36" aria-label="Tag" value={String(list.params.tags ?? '')} onChange={(e) => list.set({ tags: e.target.value })}>
            <option value="">All tags</option>{facets.data?.tags.map((t) => <option key={t}>{t}</option>)}
          </Select>
          <Select className="w-40" aria-label="Segment" value={String(list.params.segmentId ?? '')} onChange={(e) => list.set({ segmentId: e.target.value })}>
            <option value="">All segments</option>{segments.data?.data.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
          </Select>
          <Select className="w-44" aria-label="WhatsApp consent" value={String(list.params.consentWhatsapp ?? '')} onChange={(e) => list.set({ consentWhatsapp: e.target.value })}>
            <option value="">WA consent: any</option><option value="opted_in">Opted in</option><option value="opted_out">Opted out</option><option value="unknown">Unknown</option>
          </Select>
          <Select className="w-40" aria-label="Email address" value={String(list.params.emailStatus ?? '')} onChange={(e) => list.set({ emailStatus: e.target.value })}>
            <option value="">Email: any</option>{ADDRESS_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </Select>
          <Select className="w-32" aria-label="Archived" value={String(list.params.archived ?? 'false')} onChange={(e) => list.set({ archived: e.target.value })}>
            <option value="false">Active</option><option value="true">Archived</option><option value="all">All</option>
          </Select>
        </div>
        {selected.length > 0 && can('customers:write') && (
          <div className="flex flex-wrap items-center gap-2 border-b border-default bg-brand-50/60 px-4 py-2 text-sm dark:bg-brand-900/20">
            <span className="font-medium">{selected.length} selected</span>
            <Button size="sm" variant="outline" onClick={() => setBulk({ action: 'add_tags' })}>Add tags</Button>
            <Button size="sm" variant="outline" onClick={() => setBulk({ action: 'remove_tags' })}>Remove tags</Button>
            <Button size="sm" variant="outline" onClick={() => setBulk({ action: 'assign' })}>Assign</Button>
            <Button size="sm" variant="outline" onClick={() => setBulk({ action: 'set_status', value: 'contacted' })}>Set status</Button>
            <Button size="sm" variant="outline" onClick={() => setBulk({ action: list.params.archived === 'true' ? 'restore' : 'archive' })}>{list.params.archived === 'true' ? 'Restore' : 'Archive'}</Button>
            {can('customers:delete') && <Button size="sm" variant="danger" onClick={() => setBulk({ action: 'delete' })}>Delete permanently</Button>}
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
          </div>
        )}
        <DataTable columns={columns} rows={list.rows} rowKey={(c) => c._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage}
          sort={list.params.sort as string} onSortChange={(sort) => list.set({ sort })} selectable={can('customers:write')} selected={selected} onSelectedChange={setSelected}
          onRowClick={(c) => router.push(`/customers/${c._id}`)} />
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add customer" size="lg">
        {createOpen && <CustomerForm onSubmit={(p) => create.mutate(p)} submitting={create.isPending} submitLabel="Create customer" />}
      </Modal>
      <CustomFieldsModal open={fieldsOpen} onClose={() => setFieldsOpen(false)} />

      <Modal open={!!bulk && !['archive', 'restore', 'delete'].includes(bulk.action)} onClose={() => setBulk(null)} title={titleCase(bulk?.action)} size="sm"
        footer={<><Button variant="outline" onClick={() => setBulk(null)}>Cancel</Button><Button onClick={runBulk} loading={bulkMut.isPending}>Apply to {selected.length}</Button></>}>
        {bulk?.action.includes('tags') && <Input autoFocus placeholder="tag1, tag2" value={bulk.value ?? ''} onChange={(e) => setBulk({ ...bulk, value: e.target.value })} aria-label="Tags" />}
        {bulk?.action === 'assign' && <Select value={bulk.value ?? ''} onChange={(e) => setBulk({ ...bulk, value: e.target.value })} aria-label="Assignee"><option value="">Unassigned</option>{users.data?.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</Select>}
        {bulk?.action === 'set_status' && <Select value={bulk.value} onChange={(e) => setBulk({ ...bulk, value: e.target.value })} aria-label="Status">{LEAD_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>}
      </Modal>
      <ConfirmDialog open={!!bulk && ['archive', 'restore', 'delete'].includes(bulk.action)} onClose={() => setBulk(null)} onConfirm={runBulk} loading={bulkMut.isPending} danger={bulk?.action === 'delete'}
        title={`${titleCase(bulk?.action)} ${selected.length} customer(s)?`} confirmLabel={titleCase(bulk?.action)}
        message={bulk?.action === 'delete' ? 'This permanently erases these customers and their timelines. This cannot be undone.' : 'You can change this later.'} />
    </RequirePermission>
  );
}

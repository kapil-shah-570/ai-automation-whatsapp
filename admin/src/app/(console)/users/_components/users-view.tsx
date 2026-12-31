'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Mail, MapPinned, MessageCircle, Users } from 'lucide-react';
import { SearchInput } from '@/components/shared/search-input';
import { StatCard } from '@/components/shared/stat-card';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Card, Select, StatusBadge } from '@/components/ui';
import { DateRange, defaultRange } from '@/features/admin/components/date-range';
import { SentCell } from '@/features/admin/components/sent-cell';
import { useRoles } from '@/features/admin/lib/hooks';
import { hours } from '@/features/admin/lib/labels';
import type { AccountRow, Work } from '@/features/admin/lib/types';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatNumber, timeAgo, titleCase } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';
import type { PageMeta } from '@/types/api';

const num = (n: number) => <span className={n ? 'tabular-nums' : 'tabular-nums text-muted'}>{formatNumber(n)}</span>;

/** Everyone with their login and what they did in the chosen days. The platform owner sees every organization. */
export function UsersView() {
  const allOrganizations = useAuthStore((s) => !!s.me?.platformOwner);
  const roles = useRoles();
  const [range, setRange] = useState(defaultRange('30d'));
  const list = usePagedList<AccountRow>('admin-accounts', '/admin/accounts', { from: range.from, to: range.to, sort: 'last_seen' }, 25);
  const meta = list.meta as (PageMeta & { totals?: Work }) | undefined;
  const t = meta?.totals;

  const columns: Column<AccountRow>[] = [
    { key: 'person', header: 'Person', cell: (u) => (
      <div>
        <Link href={`/users/${u.id}`} className="font-medium text-brand-600 hover:underline">{u.fullName}</Link>
        <p className="text-xs text-muted">{titleCase(u.role)}{allOrganizations && ` · ${u.organization}`}</p>
        {u.status !== 'active' && <StatusBadge status={u.status} />}
      </div>
    ) },
    { key: 'login', header: 'Login', cell: (u) => (
      <div className="space-y-1">
        <p>{u.email}</p>
        <div className="flex flex-wrap gap-1">{u.hasPassword && <Badge>Password set</Badge>}{u.googleLinked && <Badge tone="blue">Google</Badge>}</div>
      </div>
    ) },
    { key: 'seen', header: 'Last seen', cell: (u) => <span className="whitespace-nowrap">{u.online ? <span className="font-medium text-green-600">Online now</span> : u.lastSeenAt ? timeAgo(u.lastSeenAt) : 'Never'}</span> },
    { key: 'emails', header: 'Emails sent', cell: (u) => <SentCell sent={u.work.emails} notSent={u.work.emailsNotSent} waiting={u.work.emailsWaiting} /> },
    { key: 'wa', header: 'WhatsApp sent', cell: (u) => <SentCell sent={u.work.whatsapp} notSent={u.work.whatsappNotSent} waiting={u.work.whatsappWaiting} /> },
    { key: 'leads', header: 'Leads found', cell: (u) => <div className="whitespace-nowrap">{num(u.work.leadsFound)}{u.work.leadSearches > 0 && <p className="text-xs text-muted">{formatNumber(u.work.leadSearches)} searches</p>}</div> },
    { key: 'contacts', header: 'Contacts added', cell: (u) => num(u.work.contactsAdded) },
    { key: 'time', header: 'Time used', cell: (u) => <span className="whitespace-nowrap tabular-nums">{u.work.minutes ? hours(u.work.minutes) : '—'}</span> },
  ];

  return (
    <>
      <div className="mb-4"><DateRange value={range} onChange={(r) => { setRange(r); list.set({ from: r.from, to: r.to }); }} /></div>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Users" icon={<Users className="h-4 w-4" />} value={meta?.total} hint={allOrganizations ? 'in every organization' : 'in your organization'} />
        <StatCard label="Emails sent" icon={<Mail className="h-4 w-4" />} value={t?.emails} hint={t && `${formatNumber(t.emailsNotSent)} not sent`} />
        <StatCard label="WhatsApp sent" icon={<MessageCircle className="h-4 w-4" />} value={t?.whatsapp} hint={t && `${formatNumber(t.whatsappNotSent)} not sent`} />
        <StatCard label="Leads found" icon={<MapPinned className="h-4 w-4" />} value={t?.leadsFound} hint={t && `${formatNumber(t.leadSearches)} searches`} />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-default p-4">
          <div className="w-64"><SearchInput value={String(list.params.search ?? '')} onChange={(v) => list.set({ search: v || undefined })} placeholder={allOrganizations ? 'Name, email, phone, organization…' : 'Name, email, phone…'} /></div>
          <Select aria-label="Role" className="w-48" value={String(list.params.role ?? '')} onChange={(e) => list.set({ role: e.target.value || undefined })}>
            <option value="">Every role</option>
            {roles.data?.roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </Select>
          <Select aria-label="Status" className="w-36" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value || undefined })}>
            <option value="">Any status</option><option value="active">Active</option><option value="disabled">Disabled</option><option value="pending">Waiting for approval</option><option value="rejected">Rejected</option>
          </Select>
          <Select aria-label="Order" className="ml-auto w-48" value={String(list.params.sort)} onChange={(e) => list.set({ sort: e.target.value })}>
            <option value="last_seen">Last seen first</option><option value="newest">Newest account first</option><option value="name">Name A–Z</option>
            <option value="emails">Most emails first</option><option value="whatsapp">Most WhatsApp first</option><option value="leads">Most leads first</option>
          </Select>
        </div>
        <DataTable columns={columns} rows={list.rows} rowKey={(u) => u.id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} meta={list.meta} onPageChange={list.setPage}
          empty={<p className="p-6 text-center text-sm text-muted">Nobody matches.</p>} />
      </Card>
    </>
  );
}

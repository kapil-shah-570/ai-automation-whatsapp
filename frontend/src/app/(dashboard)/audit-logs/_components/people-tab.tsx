'use client';
import { SearchInput } from '@/components/shared/search-input';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Card, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatNumber, timeAgo, titleCase } from '@/lib/utils';
import type { AuditPerson } from '../_lib/types';
import { PeriodFilter } from './period-filter';

/** Every person on one line. Choosing one opens their own log. */
export function PeopleTab({ showOrganization, onOpen }: { showOrganization: boolean; onOpen: (p: AuditPerson) => void }) {
  const list = usePagedList<AuditPerson>('audit-people', '/audit-logs/people', {}, 25);
  const columns: Column<AuditPerson>[] = [
    { key: 'person', header: 'Person', cell: (p) => (
      <div>
        <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(p); }} className="font-medium hover:underline">{p.fullName}</button>
        <p className="text-xs text-muted">{p.email}</p>
        {showOrganization && <p className="text-xs text-muted">{p.organization}</p>}
      </div>
    ) },
    { key: 'role', header: 'Role', cell: (p) => <div className="flex flex-wrap gap-1"><Badge tone="blue">{titleCase(p.role)}</Badge>{p.status !== 'active' && <StatusBadge status={p.status} />}</div> },
    { key: 'signins', header: 'Sign-ins', className: 'tabular-nums', cell: (p) => formatNumber(p.signins) },
    { key: 'actions', header: 'Actions', className: 'tabular-nums', cell: (p) => formatNumber(p.actions) },
    { key: 'failed', header: 'Failed', className: 'tabular-nums', cell: (p) => <span className={p.failed ? 'font-medium text-red-600 dark:text-red-400' : 'text-muted'}>{formatNumber(p.failed)}</span> },
    { key: 'last', header: 'Last seen', className: 'whitespace-nowrap', cell: (p) => (p.online ? <span className="font-medium text-green-600">Online now</span> : <span className="text-muted">{p.lastSeenAt ? timeAgo(p.lastSeenAt) : 'Never'}</span>) },
    { key: 'open', header: '', className: 'text-right', cell: () => <span className="text-sm font-medium whitespace-nowrap text-brand-600">See log</span> },
  ];
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-default p-4">
        <div className="w-64"><SearchInput value={String(list.params.search ?? '')} onChange={(search) => list.set({ search: search || undefined })} placeholder="Search name or email" /></div>
        <PeriodFilter onChange={list.set} />
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(p) => p.id} loading={list.isLoading} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={onOpen}
        empty={<p className="p-6 text-center text-sm text-muted">Nobody matches.</p>} />
    </Card>
  );
}

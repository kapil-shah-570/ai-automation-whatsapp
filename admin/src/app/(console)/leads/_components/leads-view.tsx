'use client';
import { useSearchParams } from 'next/navigation';
import { FileSpreadsheet, FileText, Trash2 } from 'lucide-react';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, Select } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api, downloadFile } from '@/lib/api-client';
import { formatDateTime, formatNumber } from '@/lib/utils';
import { useAdminOverview } from '@/features/admin/lib/hooks';
import type { AdminLeadSearch } from '@/features/admin/lib/types';

const SOURCE: Record<string, string> = { osm: 'Free map', google_places: 'Google Places', serpapi: 'SerpAPI' };
const fileBase = (s: AdminLeadSearch) => `leads-${s.keyword}-${s.location}`.replace(/[^\w.-]+/g, '-');

/** Every lead search in the company, with downloads and delete. */
export function LeadsView() {
  const sp = useSearchParams();
  const team = useAdminOverview().data?.team ?? [];
  const list = usePagedList<AdminLeadSearch>('admin-lead-searches', '/lead-finder/searches', { scope: 'all', userId: sp.get('userId') ?? undefined }, 25);
  const remove = useMutationToast((id: string) => api.delete(`/lead-finder/searches/${id}`), { success: 'Search and its results deleted', invalidate: [['admin-lead-searches'], ['admin-data']] });
  const dl = useMutationToast((v: { s?: AdminLeadSearch; format: 'xlsx' | 'csv' }) => {
    const q = v.s ? `searchId=${v.s._id}` : `scope=all${list.params.userId ? `&userId=${list.params.userId}` : ''}`;
    return downloadFile(`/lead-finder/leads/export?${q}&format=${v.format}`, `${v.s ? fileBase(v.s) : 'all-leads'}.${v.format}`);
  });

  const columns: Column<AdminLeadSearch>[] = [
    { key: 'what', header: 'Search', cell: (s) => <div><p className="font-medium">{s.keyword}</p><p className="text-xs text-muted">{s.location}</p></div> },
    { key: 'by', header: 'Searched by', cell: (s) => s.createdBy?.fullName ?? 'Deleted user' },
    { key: 'when', header: 'When', cell: (s) => <span className="whitespace-nowrap text-muted">{formatDateTime(s.createdAt)}</span> },
    { key: 'source', header: 'Source', cell: (s) => <Badge>{SOURCE[s.source] ?? s.source}</Badge> },
    { key: 'found', header: 'Found', cell: (s) => <span className="tabular-nums">{formatNumber(s.progress.found)}</span> },
    { key: 'status', header: 'Status', cell: (s) => <Badge tone={s.status === 'failed' ? 'red' : s.status === 'done' ? 'green' : 'blue'}>{s.status}</Badge> },
    {
      key: 'actions', header: '', className: 'text-right',
      cell: (s) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" disabled={!s.progress.found} onClick={() => dl.mutate({ s, format: 'xlsx' })} aria-label="Download Excel"><FileSpreadsheet className="h-4 w-4 text-green-600" /></Button>
          <Button size="sm" variant="ghost" disabled={!s.progress.found} onClick={() => dl.mutate({ s, format: 'csv' })} aria-label="Download CSV"><FileText className="h-4 w-4" /></Button>
          <Button size="sm" variant="ghost" aria-label="Delete" onClick={() => window.confirm(`Delete “${s.keyword}” by ${s.createdBy?.fullName ?? 'a deleted user'} and its ${s.progress.found} results? Contacts already added stay.`) && remove.mutate(s._id)}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ),
    },
  ];

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-default p-4">
        <Select aria-label="Person" className="w-56" value={String(list.params.userId ?? '')} onChange={(e) => list.set({ userId: e.target.value || undefined })}>
          <option value="">Everyone</option>
          {team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
        </Select>
        {list.meta && <span className="text-sm text-muted">{formatNumber(list.meta.total)} searches</span>}
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" loading={dl.isPending} onClick={() => dl.mutate({ format: 'xlsx' })}><FileSpreadsheet className="h-4 w-4" /> All results as Excel</Button>
          <Button size="sm" variant="outline" onClick={() => dl.mutate({ format: 'csv' })}><FileText className="h-4 w-4" /> CSV</Button>
        </div>
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(s) => s._id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} meta={list.meta} onPageChange={list.setPage}
        empty={<p className="p-6 text-center text-sm text-muted">No lead searches yet.</p>} />
    </Card>
  );
}

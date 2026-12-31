'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { SearchInput } from '@/components/shared/search-input';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, Select } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { downloadFile, errorMessage } from '@/lib/api-client';
import { formatDateTime, toQuery } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import { KIND_LABELS, type AuditEntry } from '../_lib/types';
import { PeriodFilter } from './period-filter';

/** The log itself, newest first: everyone, or one person when userId is given. */
export function RecordsTab({ userId, showOrganization, onPerson }: { userId?: string; showOrganization: boolean; onPerson?: (id: string) => void }) {
  const list = usePagedList<AuditEntry>('audit-logs', '/audit-logs', { userId }, 30);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    const { page: _page, limit: _limit, ...filters } = list.params;
    try { await downloadFile(`/audit-logs/export${toQuery(filters)}`, 'audit-log.csv'); } catch (e) { toast.error('Download failed', errorMessage(e)); } finally { setSaving(false); }
  };
  const columns: Column<AuditEntry>[] = [
    { key: 'at', header: 'When', className: 'whitespace-nowrap align-top', cell: (l) => <span className="text-muted">{formatDateTime(l.at)}</span> },
    { key: 'person', header: 'Who', className: 'align-top', cell: (l) => (
      <div>
        {l.person ? (onPerson ? <button type="button" onClick={() => onPerson(l.person!.id)} className="text-left font-medium hover:underline">{l.person.name}</button> : <p className="font-medium">{l.person.name}</p>)
          : <p className="text-muted">{l.email ? 'Not signed in' : 'System'}</p>}
        {(l.person?.email ?? l.email) && <p className="text-xs text-muted">{l.person?.email ?? l.email}</p>}
        {showOrganization && <p className="text-xs text-muted">{l.organization}</p>}
      </div>
    ) },
    { key: 'what', header: 'What happened', className: 'align-top', cell: (l) => (
      <div className="max-w-md" title={l.action ?? undefined}>
        <p className="font-medium">{l.title}{l.failed && <Badge tone="red" className="ml-2">Failed</Badge>}</p>
        {l.target && <p className="text-xs">Account: {l.target.name} ({l.target.email})</p>}
        {l.details && <p className="line-clamp-2 text-xs break-words text-muted">{l.details}</p>}
      </div>
    ) },
    { key: 'kind', header: 'Kind', className: 'align-top', cell: (l) => <Badge>{KIND_LABELS[l.kind]}</Badge> },
    { key: 'ip', header: 'IP address', className: 'align-top', cell: (l) => <span className="text-xs text-muted">{l.ip ?? '—'}</span> },
  ];
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-default p-4">
        <div className="w-64"><SearchInput value={String(list.params.search ?? '')} onChange={(search) => list.set({ search: search || undefined })} placeholder={userId ? 'Search what happened' : 'Search person or what happened'} /></div>
        <Select aria-label="Kind" className="w-56" value={String(list.params.kind ?? '')} onChange={(e) => list.set({ kind: e.target.value || undefined })}>
          <option value="">Everything</option>
          {Object.entries(KIND_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        <Select aria-label="Result" className="w-36" value={String(list.params.result ?? '')} onChange={(e) => list.set({ result: e.target.value || undefined })}>
          <option value="">Any result</option><option value="ok">Worked</option><option value="failed">Failed</option>
        </Select>
        <PeriodFilter onChange={list.set} />
        <Button variant="outline" className="ml-auto" loading={saving} onClick={() => void save()}><Download className="h-4 w-4" /> Download</Button>
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(l) => l.id} loading={list.isLoading} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage}
        empty={<p className="p-6 text-center text-sm text-muted">Nothing recorded for these filters.</p>} />
    </Card>
  );
}

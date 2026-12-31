'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileDown } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { RequirePermission } from '@/components/layout/require-permission';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, CardHeader, Field, Input, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api, downloadFile, errorMessage } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime, formatNumber, titleCase } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import type { ReportRun, ReportType } from '@/types/api';
import { Schedules } from './_components/schedules';

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function ReportsPage() {
  const can = usePermission();
  const canManage = can('reports:manage');
  const types = useQuery({ queryKey: ['report-types'], queryFn: () => api.get<ReportType[]>('/reports/types') });
  const [range, setRange] = useState(() => ({ from: iso(new Date(Date.now() - 30 * 86400_000)), to: iso(new Date()) }));
  const [busy, setBusy] = useState<string | null>(null);
  const runs = usePagedList<ReportRun>('report-runs', '/reports/runs', {}, 10);
  const toRange = () => ({ from: new Date(`${range.from}T00:00:00`).toISOString(), to: new Date(new Date(`${range.to}T00:00:00`).getTime() + 86400_000).toISOString() });
  const exportNow = async (t: string) => {
    setBusy(t);
    try { const r = toRange(); await downloadFile(`/reports/export?type=${t}&from=${encodeURIComponent(r.from)}&to=${encodeURIComponent(r.to)}`, `${t}_${range.from}_${range.to}.csv`); }
    catch (e) { toast.error('Export failed', errorMessage(e)); }
    finally { setBusy(null); }
  };
  const keep = useMutationToast((t: string) => api.post<ReportRun>('/reports/runs', { type: t, ...toRange() }), { success: (r) => `Report generated (${r.rows} rows)`, invalidate: [['report-runs']] });

  const runCols: Column<ReportRun>[] = [
    { key: 'type', header: 'Report', cell: (r) => <div><p className="font-medium">{titleCase(r.type)}</p><p className="text-xs text-muted">{r.scheduledReportId ? `Schedule: ${r.scheduledReportId.name}` : r.requestedBy ? `By ${r.requestedBy.fullName}` : ''}</p></div> },
    { key: 'period', header: 'Period', cell: (r) => <span className="text-xs">{formatDateTime(r.from)} – {formatDateTime(r.to)}</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
    { key: 'rows', header: 'Rows', cell: (r) => formatNumber(r.rows) },
    { key: 'expires', header: 'Kept until', cell: (r) => <span className="text-xs text-muted">{formatDateTime(r.expiresAt)}</span> },
    { key: 'dl', header: '', cell: (r) => r.status === 'completed' && <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); downloadFile(`/reports/runs/${r._id}/download`, `${r.type}_${r.from.slice(0, 10)}.csv`).catch((err) => toast.error('Download failed', errorMessage(err))); }}><Download className="h-4 w-4" /></Button> },
  ];

  return (
    <RequirePermission permission="analytics:read">
      <PageHeader title="Reports" description="CSV exports straight from your data. Values starting with = + - @ are escaped so spreadsheets never execute them." />
      <div className="space-y-4">
        <Card>
          <CardHeader title="Export" description="Choose a period, then download now or generate a copy kept for 30 days." actions={
            <div className="flex flex-wrap items-end gap-2">
              <Field label="From"><Input type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
              <Field label="To"><Input type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
            </div>
          } />
          <ul className="divide-y divide-default">
            {types.data?.map((t) => (
              <li key={t.type} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1"><p className="font-medium">{t.label}</p><p className="text-xs text-muted">{t.description}</p></div>
                {!t.allowed || !canManage ? <Badge>No permission</Badge> : (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => exportNow(t.type)} loading={busy === t.type}><FileDown className="h-4 w-4" /> Download CSV</Button>
                    <Button size="sm" variant="outline" onClick={() => keep.mutate(t.type)} loading={keep.isPending && keep.variables === t.type}>Generate & keep</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
        {canManage && <Schedules types={types.data ?? []} />}
        {canManage && (
          <Card>
            <CardHeader title="Generated reports" description="Includes scheduled runs. Files are deleted after 30 days." />
            <DataTable columns={runCols} rows={runs.rows} rowKey={(r) => r._id} loading={runs.isFetching} error={runs.error} onRetry={runs.refetch} meta={runs.meta} onPageChange={runs.setPage} empty="No generated reports yet." />
          </Card>
        )}
      </div>
    </RequirePermission>
  );
}

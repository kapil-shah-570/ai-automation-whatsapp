'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { FileSpreadsheet } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Card, CardHeader, StatusBadge } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, formatNumber } from '@/lib/utils';
import type { CustomerImport } from '@/types/api';
import { ImportDetail } from './import-detail';
import { UploadStep } from './upload-step';

export function ImportsView() {
  const router = useRouter();
  const id = useSearchParams().get('id');
  const history = usePagedList<CustomerImport>('imports', '/imports');
  const columns: Column<CustomerImport>[] = [
    { key: 'file', header: 'File', cell: (i) => <span className="flex items-center gap-2"><FileSpreadsheet className="h-4 w-4 text-muted" />{i.fileName}</span> },
    { key: 'status', header: 'Status', cell: (i) => <StatusBadge status={i.status} /> },
    { key: 'rows', header: 'Rows', cell: (i) => formatNumber(i.totalRows) },
    { key: 'result', header: 'Created / Updated / Skipped / Invalid', cell: (i) => <span className="text-xs">{i.createdCount} / {i.updatedCount} / {i.skippedCount} / <span className={i.errorCount ? 'text-red-600' : ''}>{i.errorCount}</span></span> },
    { key: 'by', header: 'By', cell: (i) => i.createdBy?.fullName },
    { key: 'createdAt', header: 'Uploaded', cell: (i) => <span className="text-xs text-muted">{formatDateTime(i.createdAt)}</span> },
  ];
  return (
    <RequirePermission permission="imports:manage">
      <PageHeader title="Import customers" description="Upload Excel (.xlsx) or CSV files. Imported customers are never messaged automatically." />
      {id ? <ImportDetail id={id} onClose={() => router.replace('/imports')} /> : <UploadStep onUploaded={(imp) => router.replace(`/imports?id=${imp._id}`)} />}
      <Card className="mt-6">
        <CardHeader title="Import history" />
        <DataTable columns={columns} rows={history.rows} rowKey={(i) => i._id} loading={history.isFetching} error={history.error} onRetry={history.refetch} meta={history.meta} onPageChange={history.setPage} onRowClick={(i) => router.replace(`/imports?id=${i._id}`)} />
      </Card>
    </RequirePermission>
  );
}

'use client';
import Link from 'next/link';
import { Badge, Button } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api, downloadFile, errorMessage } from '@/lib/api-client';
import { formatNumber } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import type { CustomerImport } from '@/types/api';

export function ProgressView({ imp }: { imp: CustomerImport }) {
  const pct = imp.totalRows ? Math.min(100, Math.round((imp.processedRows / imp.totalRows) * 100)) : 0;
  const running = ['queued', 'processing', 'cancelling'].includes(imp.status);
  const cancel = useMutationToast(() => api.post(`/imports/${imp._id}/cancel`), { success: 'Cancellation requested', invalidate: [['import', imp._id]] });
  return (
    <div className="space-y-5">
      <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="mb-1 flex justify-between text-sm"><span>{formatNumber(imp.processedRows)} of {formatNumber(imp.totalRows)} rows processed</span><span>{pct}%</span></div>
        <div className="h-2.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-brand-600 transition-all" style={{ width: `${pct}%` }} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['Created', imp.createdCount, 'green'], ['Updated', imp.updatedCount, 'blue'], ['Skipped (duplicates)', imp.skippedCount, 'gray'], ['Invalid rows', imp.errorCount, 'red']].map(([l, v, tone]) => (
          <div key={l as string} className="rounded-lg border border-default p-3"><p className="text-xs text-muted">{l}</p><p className="text-xl font-semibold"><Badge tone={tone as 'green'}>{formatNumber(v as number)}</Badge></p></div>
        ))}
      </div>
      {imp.failureReason && <p className="text-sm text-red-600">Failed: {imp.failureReason}</p>}
      <div className="flex flex-wrap gap-2">
        {imp.status === 'completed' && <Link href={`/customers?file=${imp._id}`}><Button>See the contacts in this file</Button></Link>}
        {running && imp.status !== 'cancelling' && <Button variant="outline" onClick={() => cancel.mutate(undefined)}>Cancel import</Button>}
        {imp.status === 'completed' && imp.errorCount + imp.skippedCount > 0 && (
          <Button variant="outline" onClick={() => downloadFile(`/imports/${imp._id}/errors.csv`, `import-errors-${imp._id}.csv`).catch((e) => toast.error('Download failed', errorMessage(e)))}>Download error report</Button>
        )}
      </div>
      {!!imp.errors?.length && (
        <div className="max-h-64 overflow-auto rounded-lg border border-default">
          <table className="w-full text-xs"><thead className="sticky top-0 bg-surface-2"><tr><th className="px-2 py-1.5 text-left">Row</th><th className="px-2 py-1.5 text-left">Field</th><th className="px-2 py-1.5 text-left">Issue</th><th className="px-2 py-1.5 text-left">Value</th></tr></thead>
            <tbody className="divide-y divide-[var(--border)]">{imp.errors.map((e, i) => <tr key={i}><td className="px-2 py-1">{e.row}</td><td className="px-2 py-1">{e.field}</td><td className="px-2 py-1">{e.message}</td><td className="px-2 py-1 text-muted">{e.value}</td></tr>)}</tbody></table>
        </div>
      )}
    </div>
  );
}

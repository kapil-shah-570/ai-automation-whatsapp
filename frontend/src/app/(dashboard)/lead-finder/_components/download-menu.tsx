import { FileSpreadsheet, FileText } from 'lucide-react';

export type DownloadChoice = { format: 'xlsx' | 'csv'; all: boolean };

/** Excel / CSV download choices for exactly the rows shown. */
export function DownloadMenu({ scopeText, columnCount, total, onDownload, close }: { scopeText: string; columnCount: number; total: number; onDownload: (c: DownloadChoice) => void; close: () => void }) {
  return (
    <div className="w-64 space-y-1 text-sm">
      <p className="px-2 pb-1 text-xs text-muted">{scopeText}, {columnCount} columns</p>
      <button type="button" disabled={!total} className="flex w-full items-center gap-2 rounded px-2 py-2 text-left hover:bg-surface-2 disabled:opacity-50" onClick={() => { onDownload({ format: 'xlsx', all: false }); close(); }}><FileSpreadsheet className="h-4 w-4 text-green-600" /> Excel (.xlsx)</button>
      <button type="button" disabled={!total} className="flex w-full items-center gap-2 rounded px-2 py-2 text-left hover:bg-surface-2 disabled:opacity-50" onClick={() => { onDownload({ format: 'csv', all: false }); close(); }}><FileText className="h-4 w-4" /> CSV</button>
      <div className="my-1 border-t border-default" />
      <button type="button" disabled={!total} className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-xs text-muted hover:bg-surface-2 disabled:opacity-50" onClick={() => { onDownload({ format: 'xlsx', all: true }); close(); }}><FileSpreadsheet className="h-4 w-4" /> Excel with every column</button>
    </div>
  );
}

'use client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PageMeta } from '@/types/api';
import { Spinner } from '@/components/ui/spinner';

/** "1–20 of 340" with previous / next page buttons. */
export const Pagination = ({ meta, onPageChange, loading }: { meta: PageMeta; onPageChange: (p: number) => void; loading?: boolean }) => {
  const from = meta.total ? (meta.page - 1) * meta.limit + 1 : 0;
  const to = Math.min(meta.page * meta.limit, meta.total);
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 border-t border-default px-4 py-3 text-sm text-muted">
      <span>{from}–{to} of {meta.total.toLocaleString()}</span>
      <div className="flex items-center gap-1">
        {loading && <Spinner className="mr-2 h-4 w-4" />}
        <button className="rounded-md p-1.5 hover:bg-surface-2 disabled:opacity-40" disabled={meta.page <= 1} onClick={() => onPageChange(meta.page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
        <span className="px-2">Page {meta.page} of {meta.pages}</span>
        <button className="rounded-md p-1.5 hover:bg-surface-2 disabled:opacity-40" disabled={meta.page >= meta.pages} onClick={() => onPageChange(meta.page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </nav>
  );
};

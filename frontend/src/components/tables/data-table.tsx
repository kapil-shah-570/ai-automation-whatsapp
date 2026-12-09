'use client';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PageMeta } from '@/types/api';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { Spinner } from '@/components/ui/spinner';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  sortable?: boolean;
  className?: string;
}

interface Props<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  meta?: PageMeta;
  onPageChange?: (p: number) => void;
  sort?: string;
  onSortChange?: (s: string) => void;
  selectable?: boolean;
  selected?: string[];
  onSelectedChange?: (ids: string[]) => void;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
}

export function DataTable<T>({ columns, rows, rowKey, loading, error, onRetry, meta, onPageChange, sort, onSortChange, selectable, selected = [], onSelectedChange, onRowClick, empty }: Props<T>) {
  const ids = rows?.map(rowKey) ?? [];
  const allSelected = ids.length > 0 && ids.every((id) => selected.includes(id));
  const toggleAll = () => onSelectedChange?.(allSelected ? selected.filter((s) => !ids.includes(s)) : [...new Set([...selected, ...ids])]);
  const toggle = (id: string) => onSelectedChange?.(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  const sortDir = (key: string) => (sort === key ? 'asc' : sort === `-${key}` ? 'desc' : null);

  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-default bg-surface-2/60 text-xs tracking-wide text-muted uppercase">
            <tr>
              {selectable && (
                <th className="w-10 px-4 py-2.5"><input type="checkbox" aria-label="Select all rows" checked={allSelected} onChange={toggleAll} className="accent-brand-600" /></th>
              )}
              {columns.map((c) => {
                const dir = sortDir(c.key);
                return (
                  <th key={c.key} className={cn('px-4 py-2.5 font-medium whitespace-nowrap', c.className)} aria-sort={dir ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                    {c.sortable && onSortChange ? (
                      <button className="inline-flex items-center gap-1 uppercase hover:text-default" onClick={() => onSortChange(dir === 'asc' ? `-${c.key}` : c.key)}>
                        {c.header}{dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : dir === 'desc' ? <ArrowDown className="h-3 w-3" /> : null}
                      </button>
                    ) : c.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {loading && !rows ? (
              <tr><td colSpan={columns.length + (selectable ? 1 : 0)} className="py-12"><div className="flex justify-center text-muted"><Spinner /></div></td></tr>
            ) : rows && rows.length ? (
              rows.map((r) => {
                const id = rowKey(r);
                return (
                  <tr key={id} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cn('transition', onRowClick && 'cursor-pointer hover:bg-surface-2/60', selected.includes(id) && 'bg-brand-50/50 dark:bg-brand-900/10')}>
                    {selectable && (
                      <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label="Select row" checked={selected.includes(id)} onChange={() => toggle(id)} className="accent-brand-600" />
                      </td>
                    )}
                    {columns.map((c) => <td key={c.key} className={cn('px-4 py-2.5', c.className)}>{c.cell(r)}</td>)}
                  </tr>
                );
              })
            ) : (
              <tr><td colSpan={columns.length + (selectable ? 1 : 0)}>{empty ?? <EmptyState title="No records found" />}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {meta && onPageChange && <Pagination meta={meta} onPageChange={onPageChange} loading={loading} />}
    </div>
  );
}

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

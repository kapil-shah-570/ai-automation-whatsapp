'use client';
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { Badge, Button, Checkbox } from '@/components/ui';
import { SearchInput } from '@/components/shared/search-input';
import { Pagination } from '@/components/tables/pagination';
import { api } from '@/lib/api-client';
import type { Customer } from '@/types/api';

interface Props { selected: Record<string, string>; onChange: (s: Record<string, string>) => void }

/** Pick people one by one (search by name, number or email). selected maps id → name. */
export function ContactPicker({ selected, onChange }: Props) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['send-pick', search, page], placeholderData: keepPreviousData,
    queryFn: () => api.list<Customer>(`/customers?limit=10&page=${page}${search ? `&search=${encodeURIComponent(search)}` : ''}`),
  });
  const ids = Object.keys(selected);
  const toggle = (c: Customer) => {
    const next = { ...selected };
    if (next[c._id]) delete next[c._id]; else next[c._id] = c.fullName;
    onChange(next);
  };
  const rows = q.data?.data ?? [];
  const allOnPage = rows.length > 0 && rows.every((c) => selected[c._id]);
  return (
    <div className="space-y-3 rounded-lg border border-default p-3">
      <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search by name, number or email" />
      {ids.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium">{ids.length} picked:</span>
          {ids.slice(0, 12).map((id) => (
            <Badge key={id} tone="blue">{selected[id]} <button type="button" aria-label={`Remove ${selected[id]}`} className="ml-1" onClick={() => { const n = { ...selected }; delete n[id]; onChange(n); }}><X className="h-3 w-3" /></button></Badge>
          ))}
          {ids.length > 12 && <span className="text-xs text-muted">and {ids.length - 12} more</span>}
          <Button size="sm" variant="ghost" onClick={() => onChange({})}>Clear</Button>
        </div>
      )}
      <ul className="divide-y divide-[var(--border)] text-sm">
        {rows.length > 0 && (
          <li className="py-1.5"><Checkbox label="Pick everyone on this page" checked={allOnPage} onChange={() => {
            const next = { ...selected };
            rows.forEach((c) => { if (allOnPage) delete next[c._id]; else next[c._id] = c.fullName; });
            onChange(next);
          }} /></li>
        )}
        {rows.map((c) => (
          <li key={c._id} className="flex items-center gap-3 py-1.5">
            <Checkbox checked={!!selected[c._id]} onChange={() => toggle(c)} aria-label={`Pick ${c.fullName}`} />
            <span className="min-w-0 flex-1 truncate">{c.fullName}</span>
            <span className="text-xs text-muted">{c.phone ?? c.email ?? 'No number'}</span>
          </li>
        ))}
        {!q.isLoading && rows.length === 0 && <li className="py-3 text-center text-xs text-muted">No contacts found.</li>}
      </ul>
      {q.data?.meta && q.data.meta.pages > 1 && <Pagination meta={q.data.meta} onPageChange={setPage} loading={q.isFetching} />}
    </div>
  );
}

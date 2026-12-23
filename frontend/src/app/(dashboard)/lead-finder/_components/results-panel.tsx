'use client';
import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { DataTable } from '@/components/tables/data-table';
import { Card, Spinner } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api, downloadFile } from '@/lib/api-client';
import { formatNumber, toQuery } from '@/lib/utils';
import { COLUMNS, RUNNING, type Lead, type LeadFacets, type LeadSearch, type Scope } from '../_lib/types';
import { FILTER_KEYS } from '../_lib/results-options';
import { useVisibleColumns } from '../_lib/use-visible-columns';
import { AddToContactsModal } from './add-to-contacts-modal';
import type { DownloadChoice } from './download-menu';
import { leadColumns } from './lead-columns';
import { NoResults } from './no-results';
import { ResultsActions } from './results-actions';
import { ResultsFilters } from './results-filters';
import { ResultsHeader } from './results-header';
import { SearchProgress } from './search-progress';

/**
 * Results of one search, or of all your searches at once (searchId null), shown like a spreadsheet:
 * filter any column, pick columns, sort, download Excel/CSV of exactly what you see, and add it to contacts in one click.
 */
export const ResultsPanel = ({ searchId, scope = 'mine', onEdit }: { searchId: string | null; scope?: Scope; onEdit?: () => void }) => {
  const search = useQuery({
    queryKey: ['lead-search', searchId],
    queryFn: () => api.get<LeadSearch>(`/lead-finder/searches/${searchId}`),
    enabled: !!searchId,
    refetchInterval: (q) => (q.state.data && RUNNING.includes(q.state.data.status) ? 2500 : false),
  });
  const s = search.data;
  const running = !!s && RUNNING.includes(s.status);
  const list = usePagedList<Lead>('lead-results', '/lead-finder/leads', searchId ? { searchId } : { scope }, 25);
  const p = list.params;
  const query = useMemo(() => ({ ...(searchId ? { searchId } : { scope }), sort: p.sort, ...Object.fromEntries(FILTER_KEYS.map((k) => [k, p[k]])) }), [p, searchId, scope]);
  const facetQuery = useMemo(() => Object.fromEntries(Object.entries(query).filter(([k]) => k !== 'sort')), [query]);
  const facets = useQuery({ queryKey: ['lead-facets', facetQuery], queryFn: () => api.get<LeadFacets>(`/lead-finder/leads/facets${toQuery(facetQuery)}`), placeholderData: keepPreviousData });

  // Keep the table filling in while a search runs.
  const tick = `${s?.status}-${s?.progress.found}-${s?.progress.enriched}`;
  const { refetch } = list;
  const refetchFacets = facets.refetch;
  useEffect(() => { if (searchId) { void refetch(); void refetchFacets(); } }, [tick, refetch, refetchFacets, searchId]);

  const [visible, setVisible] = useVisibleColumns();
  const shownCols = useMemo(() => (searchId ? visible.filter((c) => c !== 'search') : visible), [visible, searchId]);
  const [selected, setSelected] = useState<string[]>([]);
  const [tag, setTag] = useState('');
  const [confirmAdd, setConfirmAdd] = useState(false);
  const setFilter = (patch: Record<string, unknown>) => { setSelected([]); list.set(patch); };
  const activeFilters = FILTER_KEYS.filter((k) => (Array.isArray(p[k]) ? (p[k] as unknown[]).length > 0 : p[k] !== undefined && p[k] !== ''));
  const total = list.meta?.total ?? 0;

  const inv = [['lead-search', searchId], ['lead-results'], ['lead-facets'], ['lead-searches']];
  const importLeads = useMutationToast(
    () => api.post<{ imported: number; duplicates: number; skipped: number; matched: number }>('/lead-finder/leads/import', { query, ids: selected.length ? selected : undefined, tags: tag ? [tag] : [] }),
    { success: (r) => `${r.imported} added to contacts · ${r.duplicates} already there · ${r.skipped} skipped (no phone or email)`, invalidate: inv, onSuccess: () => { setSelected([]); setConfirmAdd(false); } },
  );
  const dl = useMutationToast((v: DownloadChoice) => {
    const columns = v.all ? undefined : COLUMNS.filter((c) => shownCols.includes(c.key)).flatMap((c) => c.export);
    const name = (s ? `leads-${s.keyword}-${s.location}` : `leads-${new Date().toISOString().slice(0, 10)}`).replace(/[^\w.-]+/g, '-');
    return downloadFile(`/lead-finder/leads/export${toQuery({ ...query, format: v.format, columns, ids: selected.length ? selected : undefined })}`, `${name}.${v.format}`);
  });

  const f = facets.data;
  const amenityLabel = useMemo(() => new Map((f?.amenities ?? []).map((a) => [a.value, a.label])), [f]);
  const columns = useMemo(() => leadColumns({ shownCols, running, amenityLabel }), [shownCols, running, amenityLabel]);

  if (searchId && !s) return <Card className="flex justify-center p-10"><Spinner /></Card>;
  // Still looking and nothing found yet: show progress only. Filters appear once there is something to filter.
  if (s && (s.status === 'queued' || s.status === 'searching') && !s.progress.found) return <SearchProgress s={s} />;
  // Finished with nothing: help them change the search instead of showing empty filters.
  if (s && !running && !s.progress.found) return <NoResults s={s} onEdit={onEdit} />;

  const scopeText = selected.length ? `${selected.length} selected` : `${formatNumber(total)}${activeFilters.length ? ' filtered' : ''} rows`;
  return (
    <Card>
      <ResultsHeader s={s} scope={scope} running={running} f={f} filtered={activeFilters.length > 0} />
      <ResultsFilters p={p} f={f} searchId={searchId} enriching={s?.status === 'enriching'} activeFilters={activeFilters}
        setFilter={setFilter} setSort={(sort) => list.set({ sort })} visible={visible} setVisible={setVisible} />
      <ResultsActions scopeText={scopeText} selectedCount={selected.length} total={total} running={running} columnCount={shownCols.length} tag={tag} setTag={setTag}
        adding={importLeads.isPending} onAdd={() => (selected.length ? importLeads.mutate(undefined) : setConfirmAdd(true))} onClearSelection={() => setSelected([])} onDownload={(c) => dl.mutate(c)} />

      <DataTable columns={columns} rows={list.rows} rowKey={(l) => l._id} loading={list.isFetching && !list.rows} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage}
        selectable selected={selected} onSelectedChange={setSelected}
        empty={<p className="p-8 text-center text-sm text-muted">{running ? 'Searching… results appear here as they are found.' : activeFilters.length ? 'No rows match these filters.' : 'No businesses found. Try a bigger distance or another word.'}</p>} />
      <p className="flex items-center gap-1 border-t border-default px-4 py-3 text-xs text-muted">
        <ExternalLink className="h-3 w-3" /> Added contacts start with consent “unknown”: marketing messages stay blocked until they opt in. Contact businesses one-to-one first and follow local anti-spam rules.
      </p>

      <AddToContactsModal open={confirmAdd} onClose={() => setConfirmAdd(false)} total={total} tag={tag} activeFilters={activeFilters} loading={importLeads.isPending} onConfirm={() => importLeads.mutate(undefined)} />
    </Card>
  );
};

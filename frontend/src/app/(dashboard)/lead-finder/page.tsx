'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Layers, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Badge, Button, Card, CardHeader, Tabs } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { cn, timeAgo } from '@/lib/utils';
import { RUNNING, type LeadSearch, type Scope } from './_lib/types';
import { useAuthStore } from '@/stores/auth-store';
import { SearchForm, type SearchInputs } from './_components/search-form';
import { ResultsPanel } from './_components/results-panel';

const SOURCE_SHORT = { osm: 'Free map', google_places: 'Google', serpapi: 'SerpAPI' };

export default function LeadFinderPage() {
  // Each person sees their own searches; admins can switch to everyone's.
  const isAdmin = useAuthStore((st) => !!st.me?.permissions.includes('users:manage'));
  const [scope, setScope] = useState<Scope>('mine');
  const searches = usePagedList<LeadSearch>('lead-searches', '/lead-finder/searches', { scope }, 10);
  // Step 1 (search) comes first; results and filters show once a search is started or a past one is opened.
  const [current, setCurrent] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ initial?: Partial<SearchInputs> } | null>(null);
  const ALL = 'all';
  const showForm = !current || !!editing;
  const open = (id: string | null) => { setCurrent(id); setEditing(null); };
  const active = useQuery({ queryKey: ['lead-search', current], queryFn: () => api.get<LeadSearch>(`/lead-finder/searches/${current}`), enabled: !!current && current !== ALL });
  const a = current && current !== ALL ? active.data : undefined;
  const editCurrent = () => setEditing({ initial: a ? { keyword: a.keyword, location: a.location, radiusKm: a.radiusKm, source: a.source, maxResults: a.maxResults, enrich: a.enrich, checkHiring: a.checkHiring ?? true, details: a.details ?? true, checkJobs: a.checkJobs ?? false } : undefined });
  const remove = useMutationToast((id: string) => api.delete(`/lead-finder/searches/${id}`), { success: 'Search deleted', invalidate: [['lead-searches']], onSuccess: (_d, id) => id === current && open(null) });

  return (
    <RequirePermission permission="imports:manage">
      <PageHeader title="Find new leads" description="Search businesses by type and place: get their name, address, phone, email, website and social pages, then add them to your contacts." />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          {showForm && (
            <SearchForm key={JSON.stringify(editing?.initial ?? {})} initial={editing?.initial} onStarted={(s) => open(s._id)} onCancel={current ? () => setEditing(null) : undefined} />
          )}
          {!showForm && current && (
            <Card className="flex flex-wrap items-center gap-3 p-4">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-green-600 text-xs font-semibold text-white"><Search className="h-3.5 w-3.5" /></span>
              <div className="min-w-0 flex-1">
                {current === ALL
                  ? <p className="font-medium">{scope === 'all' ? 'All leads from every search' : 'All your leads in one table'}</p>
                  : <p className="truncate font-medium">“{a?.keyword ?? '…'}” near {a?.location ?? '…'}</p>}
                {a && <p className="text-xs text-muted">{SOURCE_SHORT[a.source]} · {a.source === 'osm' ? `${a.radiusKm} km · ` : ''}up to {a.maxResults} · {a.enrich ? 'websites checked for emails' : 'no website check'}</p>}
              </div>
              {current !== ALL && a?.mine !== false && <Button size="sm" variant="outline" onClick={editCurrent}><Pencil className="h-4 w-4" /> Change & search again</Button>}
              <Button size="sm" onClick={() => setEditing({})}><Plus className="h-4 w-4" /> New search</Button>
            </Card>
          )}
          {current && !editing && <ResultsPanel key={`${current}-${scope}`} searchId={current === ALL ? null : current} scope={scope} onEdit={editCurrent} />}
          {!current && !!searches.rows?.length && (
            <p className="text-center text-sm text-muted">Or open one of your earlier searches on the right to see its results and filters.</p>
          )}
        </div>
        <Card className="h-fit">
          <CardHeader title={scope === 'all' ? 'Everyone’s searches' : 'Your searches'} />
          {isAdmin && (
            <Tabs className="px-4" value={scope} onChange={(k) => { setScope(k as Scope); searches.set({ scope: k }); open(null); }}
              items={[{ key: 'mine', label: 'Mine' }, { key: 'all', label: 'Everyone’s' }]} />
          )}
          {!!searches.rows?.length && (
            <button className={cn('flex w-full items-center gap-2 border-b border-default px-4 py-3 text-left text-sm font-medium', current === ALL && 'bg-surface-2')} onClick={() => open(ALL)}>
              <Layers className="h-4 w-4 text-brand-600" /> {scope === 'all' ? 'All leads, every search' : 'All my leads in one table'}
            </button>
          )}
          {!searches.rows?.length && <p className="p-5 text-sm text-muted">No searches yet. Try “restaurant” in your city.</p>}
          <ul className="divide-y divide-[var(--border)]">
            {searches.rows?.map((s) => (
              <li key={s._id} className={cn('flex items-start gap-2 px-4 py-3 text-sm', s._id === current && 'bg-surface-2')}>
                <button className="min-w-0 flex-1 text-left" onClick={() => open(s._id)}>
                  <p className="truncate font-medium">{s.keyword}</p>
                  <p className="truncate text-xs text-muted">{s.location}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted">
                    <Badge tone={s.status === 'failed' ? 'red' : RUNNING.includes(s.status) ? 'blue' : 'green'}>{RUNNING.includes(s.status) ? 'running' : s.status}</Badge>
                    {s.progress.found} found · {SOURCE_SHORT[s.source]} · {timeAgo(s.createdAt)}{scope === 'all' && s.createdBy ? ` · ${s.createdBy.fullName}` : ''}
                  </p>
                </button>
                <Button size="icon" variant="ghost" aria-label={`Delete search ${s.keyword}`} onClick={() => window.confirm(`Delete the search “${s.keyword}” and its ${s.progress.found} results? Contacts already added stay.`) && remove.mutate(s._id)}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
          {searches.meta && searches.meta.pages > 1 && (
            <div className="flex justify-between border-t border-default p-3">
              <Button size="sm" variant="ghost" disabled={searches.meta.page <= 1} onClick={() => searches.setPage(searches.meta!.page - 1)}>Newer</Button>
              <Button size="sm" variant="ghost" disabled={searches.meta.page >= searches.meta.pages} onClick={() => searches.setPage(searches.meta!.page + 1)}>Older</Button>
            </div>
          )}
        </Card>
      </div>
    </RequirePermission>
  );
}

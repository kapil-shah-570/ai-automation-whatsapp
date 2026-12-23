import { Badge, Spinner } from '@/components/ui';
import { formatNumber } from '@/lib/utils';
import { STATUS_LABEL, type LeadFacets, type LeadSearch, type Scope } from '../_lib/types';

/** Title, progress and totals above the results table. */
export function ResultsHeader({ s, scope, running, f, filtered }: { s?: LeadSearch; scope: Scope; running: boolean; f?: LeadFacets; filtered: boolean }) {
  return (
    <div className="border-b border-default p-4">
      {s ? (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">“{s.keyword}” near {s.location}</h2>
              <p className="text-sm text-muted">{s.center?.label ?? ''}{s.createdBy && !s.mine ? ` · searched by ${s.createdBy.fullName}` : ''}</p>
            </div>
            <div className="flex items-center gap-2 text-sm">{running && <Spinner />}<Badge tone={s.status === 'failed' ? 'red' : s.status === 'done' ? 'green' : 'blue'}>{STATUS_LABEL[s.status]}</Badge></div>
          </div>
          {s.status === 'enriching' && s.progress.toEnrich > 0 && (
            <div className="mt-3">
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-brand-600 transition-all" style={{ width: `${Math.round((s.progress.enriched / s.progress.toEnrich) * 100)}%` }} /></div>
              <p className="mt-1 text-xs text-muted">Websites checked: {s.progress.enriched} of {s.progress.toEnrich}{s.checkHiring !== false ? ' (contacts, services, careers pages)' : ''}</p>
            </div>
          )}
          {(s.progress.jobs ?? 0) > 0 && <p className="mt-2 text-xs text-muted">Google Jobs: {s.progress.jobs} job listings from {s.progress.hiringCompanies} companies.</p>}
          {s.error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{s.error}</p>}
        </>
      ) : (
        <div><h2 className="font-semibold">{scope === 'all' ? 'Everyone’s leads' : 'All my leads'}</h2><p className="text-sm text-muted">Every business from {scope === 'all' ? 'every search in your company' : 'all of your searches'}, in one table.</p></div>
      )}
      {f && (
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <Badge tone="blue">{formatNumber(f.totals.total)} {filtered ? 'match' : 'found'}</Badge>
          <Badge tone="green">{formatNumber(f.totals.withPhone)} with phone</Badge>
          <Badge tone="green">{formatNumber(f.totals.withEmail)} with email</Badge>
          <Badge>{formatNumber(f.totals.withWebsite)} with website</Badge>
          {f.totals.hiring > 0 && <Badge tone="green">{formatNumber(f.totals.hiring)} hiring</Badge>}
          {f.totals.hiringInternational > 0 && <Badge tone="blue">{formatNumber(f.totals.hiringInternational)} hire internationally</Badge>}
          {f.totals.withAmenities > 0 && <Badge>{formatNumber(f.totals.withAmenities)} with services listed</Badge>}
          <Badge tone="purple">{formatNumber(f.totals.inContacts)} in contacts</Badge>
        </div>
      )}
    </div>
  );
}

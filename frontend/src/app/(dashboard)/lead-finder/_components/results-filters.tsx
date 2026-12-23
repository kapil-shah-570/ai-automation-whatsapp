import { Check, Columns3, X } from 'lucide-react';
import { SearchInput } from '@/components/shared/search-input';
import { Button, Select } from '@/components/ui';
import { cn, titleCase } from '@/lib/utils';
import { BLANK, HIRING_LABEL, LEAD_STATUS_LABEL, SOURCE_LABEL, type LeadFacets } from '../_lib/types';
import { FILTER_KEYS, HAS_OPTIONS, QUICK, SORT_OPTIONS, blankLabel, type QuickFilter } from '../_lib/results-options';
import { ColumnPicker } from './column-picker';
import { FilterMenu, type Option } from './filter-menu';
import { Popover } from './popover';
import { RatingPriceFilter } from './rating-price-filter';
import { StepHeading } from './step-heading';

/** Step 2: quick filter chips first, then Excel-style column filters, sort and column choice. */
export function ResultsFilters({ p, f, searchId, enriching, activeFilters, setFilter, setSort, visible, setVisible }: {
  p: Record<string, unknown>; f?: LeadFacets; searchId: string | null; enriching: boolean; activeFilters: readonly string[];
  setFilter: (patch: Record<string, unknown>) => void; setSort: (sort: string) => void; visible: string[]; setVisible: (cols: string[]) => void;
}) {
  const arr = (k: string) => (Array.isArray(p[k]) ? (p[k] as string[]) : []);
  const toggleQuick = (q: QuickFilter) => {
    const cur = arr(q.key);
    setFilter({ [q.key]: cur.includes(q.value) ? cur.filter((x) => x !== q.value) : [...cur, q.value] });
  };
  const statusOptions: Option[] = Object.entries(LEAD_STATUS_LABEL).map(([value, label]) => ({ value, label }));
  const hiringOptions: Option[] = Object.entries(HIRING_LABEL).map(([value, label]) => ({ value, label, count: f?.hiring.find((h) => h.value === value)?.count }));

  return (
    <div className="space-y-3 border-b border-default p-4">
      <StepHeading n={2} title="Filter the results">
        {enriching && <span className="text-xs text-muted">Emails are still being added from websites; counts update live.</span>}
        {activeFilters.length > 0 && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setFilter(Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])))}><X className="h-3.5 w-3.5" /> Clear all filters</Button>}
      </StepHeading>
      <div className="flex flex-wrap gap-2">
        {QUICK.map((q) => {
          const on = arr(q.key).includes(q.value);
          return (
            <button key={q.label} type="button" aria-pressed={on} onClick={() => toggleQuick(q)}
              className={cn('inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm transition', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-default hover:bg-surface-2')}>
              {on && <Check className="h-3.5 w-3.5" />}{q.label}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-muted">More filters</span>
        <div className="w-56"><SearchInput value={String(p.search ?? '')} onChange={(v) => setFilter({ search: v })} placeholder="Search name, email, phone…" /></div>
        <FilterMenu label="Category" selected={arr('categories')} onChange={(v) => setFilter({ categories: v })} options={(f?.categories ?? []).map((o) => ({ value: o.value, label: o.value === BLANK ? '(blank)' : titleCase(o.value), count: o.count }))} />
        <FilterMenu label="City" selected={arr('cities')} onChange={(v) => setFilter({ cities: v })} options={(f?.cities ?? []).map((o) => ({ value: o.value, label: blankLabel(o.value), count: o.count }))} />
        <FilterMenu label="Services" selected={arr('amenities')} onChange={(v) => setFilter({ amenities: v })} hint="Shows businesses that have every ticked item"
          options={(f?.amenities ?? []).map((a) => ({ value: a.value, label: a.label, count: a.count }))} />
        <FilterMenu label="Hiring" selected={arr('hiring')} onChange={(v) => setFilter({ hiring: v })} options={hiringOptions} searchable={false} />
        <FilterMenu label="Contact info" selected={arr('has')} onChange={(v) => setFilter({ has: v })} options={HAS_OPTIONS} searchable={false} />
        <FilterMenu label="Status" selected={arr('status')} onChange={(v) => setFilter({ status: v })} options={statusOptions} searchable={false} />
        {!searchId && <FilterMenu label="Source" selected={arr('sources')} onChange={(v) => setFilter({ sources: v })} options={(f?.sources ?? []).map((o) => ({ value: o.value, label: SOURCE_LABEL[o.value] ?? o.value, count: o.count }))} searchable={false} />}
        <Popover active={p.minRating !== undefined || p.minReviews !== undefined || p.maxPrice !== undefined} label="Rating & price">
          {() => <RatingPriceFilter p={p} setFilter={setFilter} />}
        </Popover>
        <Select aria-label="Sort" className="w-40" value={String(p.sort ?? 'oldest')} onChange={(e) => setSort(e.target.value)}>
          {SORT_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <Popover align="right" label={<><Columns3 className="h-4 w-4" /> Columns</>}>
          {() => <ColumnPicker visible={visible} setVisible={setVisible} hideSearch={!!searchId} />}
        </Popover>
      </div>
    </div>
  );
}

'use client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { Badge, Button, Card, Field, Input, Select, Switch } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { LeadSearch, LeadSourceInfo, LeadSourceKey } from '../_lib/types';

const EXAMPLES = ['hotel', 'resort', 'restaurant', 'bar', 'night club', 'construction company', 'manpower agency', 'IT company', 'hospital', 'school', 'factory', 'real estate'];

/** "What" + "where" + options. Free OpenStreetMap is the default; paid sources unlock once their key is connected. */
export type SearchInputs = { keyword: string; location: string; radiusKm: number; source: LeadSourceKey; maxResults: number; enrich: boolean; checkHiring: boolean; details: boolean; checkJobs: boolean };

export const SearchForm = ({ onStarted, initial, onCancel }: { onStarted: (s: LeadSearch) => void; initial?: Partial<SearchInputs>; onCancel?: () => void }) => {
  const sources = useQuery({ queryKey: ['lead-sources'], queryFn: () => api.get<LeadSourceInfo[]>('/lead-finder/sources') });
  const [keyword, setKeyword] = useState(initial?.keyword ?? '');
  const [location, setLocation] = useState(initial?.location ?? '');
  const [radiusKm, setRadiusKm] = useState(initial?.radiusKm ?? 5);
  const [source, setSource] = useState<LeadSourceKey>(initial?.source ?? 'osm');
  const [maxResults, setMaxResults] = useState(initial?.maxResults ?? 60);
  const [enrich, setEnrich] = useState(initial?.enrich ?? true);
  const [checkHiring, setCheckHiring] = useState(initial?.checkHiring ?? true);
  const [details, setDetails] = useState(initial?.details ?? true);
  const [checkJobs, setCheckJobs] = useState(initial?.checkJobs ?? false);
  const serpReady = !!sources.data?.find((x) => x.key === 'serpapi')?.available;
  const chosen = sources.data?.find((s) => s.key === source);

  const start = useMutationToast(() => api.post<LeadSearch>('/lead-finder/searches', { keyword, location, radiusKm, source, maxResults: Math.min(maxResults, chosen?.maxResults ?? 200), enrich, checkHiring: enrich && checkHiring, details, checkJobs: serpReady && checkJobs }), {
    success: 'Searching now. Filters appear as soon as businesses are found.', invalidate: [['lead-searches']], onSuccess: (s) => onStarted(s),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (keyword.trim().length >= 2 && location.trim().length >= 2) start.mutate(undefined); };

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">1</span>
        <h2 className="font-semibold">Find businesses</h2>
        <span className="text-sm text-muted">Say what and where. Filters come after the search.</span>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="What are you looking for?" hint="A type of business or a name">
            <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="e.g. restaurant, dentist, IT company" required minLength={2} />
          </Field>
          <Field label="Where?" hint="Area, city and country work best">
            <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Thamel, Kathmandu, Nepal" required minLength={2} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((x) => <button key={x} type="button" onClick={() => setKeyword(x)} className="rounded-full border border-default px-2.5 py-0.5 text-xs text-muted hover:text-default">{x}</button>)}
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Search with">
            <Select value={source} onChange={(e) => setSource(e.target.value as LeadSourceKey)}>
              {sources.data?.map((s) => <option key={s.key} value={s.key} disabled={!s.available}>{s.label}{s.available ? '' : ' (connect key first)'}</option>)}
            </Select>
          </Field>
          <Field label="Distance around the place" hint={source === 'osm' ? undefined : 'Google decides the area for paid sources'}>
            <Select value={String(radiusKm)} onChange={(e) => setRadiusKm(Number(e.target.value))} disabled={source !== 'osm'}>
              {[1, 2, 5, 10, 25, 50].map((k) => <option key={k} value={k}>{k} km</option>)}
            </Select>
          </Field>
          <Field label="Maximum results">
            <Select value={String(maxResults)} onChange={(e) => setMaxResults(Number(e.target.value))}>
              {[20, 60, 100, 200].map((n) => <option key={n} value={n} disabled={!!chosen && n > chosen.maxResults}>{n}{chosen && n > chosen.maxResults ? ` (max ${chosen.maxResults})` : ''}</option>)}
            </Select>
          </Field>
        </div>

        {chosen && (
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <Badge tone={chosen.free ? 'green' : 'purple'}>{chosen.free ? 'Free' : 'Paid key'}</Badge>{chosen.note}
            {sources.data?.some((s) => !s.available) && <Link href="/integrations#leads" className="text-brand-600 hover:underline">Add a Google Places or SerpAPI key</Link>}
          </p>
        )}

        <div className="space-y-3 rounded-lg border border-default p-4">
          <p className="text-sm font-medium">What to find out about each business</p>
          <Switch checked={enrich} onChange={setEnrich} label="Read their websites for emails, phones and social pages (free)" description="Home, contact, careers and facilities pages. Slower, but finds far more." />
          <div className="grid gap-3 pl-1 md:grid-cols-2">
            <Switch checked={enrich && checkHiring} onChange={setCheckHiring} disabled={!enrich}
              label="Are they hiring? Do they hire internationally?" description="Looks for careers pages, open jobs, visa sponsorship, relocation and overseas candidates." />
            <Switch checked={details} onChange={setDetails}
              label="Services & amenities" description={source === 'google_places' ? 'Pool, bar, club, spa, Wi-Fi, parking… Google charges a little more per search for these details.' : 'Pool, bar, club, spa, Wi-Fi, parking… from the map and their website.'} />
          </div>
          {serpReady ? (
            <Switch checked={checkJobs} onChange={setCheckJobs} label="Also search Google Jobs for who is hiring (SerpAPI)"
              description="Marks businesses with job listings and adds hiring companies that are not on the map. Uses up to 3 SerpAPI credits." />
          ) : (
            <p className="text-xs text-muted">Add a SerpAPI key in <Link href="/integrations#leads" className="text-brand-600 hover:underline">Connections</Link> to also check Google Jobs for companies that are hiring.</p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={start.isPending} disabled={keyword.trim().length < 2 || location.trim().length < 2}><Search className="h-4 w-4" /> Find businesses</Button>
          {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Back to results</Button>}
        </div>
      </form>
    </Card>
  );
};

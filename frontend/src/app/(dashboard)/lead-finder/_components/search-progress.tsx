import { Check } from 'lucide-react';
import { Card, Spinner } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { LeadSearch } from '../_lib/types';

/** Shown while a search is still looking for businesses and nothing is found yet. */
export function SearchProgress({ s }: { s: LeadSearch }) {
  return (
    <Card className="p-6">
      <div className="flex items-start gap-4">
        <Spinner className="mt-1" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Finding “{s.keyword}” near {s.location}…</h2>
          <ol className="mt-3 space-y-1.5 text-sm">
            <li className="flex items-center gap-2"><Check className="h-4 w-4 text-green-600" /> Search started</li>
            <li className={cn('flex items-center gap-2', s.status === 'searching' ? 'font-medium' : 'text-muted')}>{s.status === 'searching' ? <Spinner className="h-4 w-4" /> : <span className="h-4 w-4" />} Looking up the place and finding businesses on the map</li>
            {s.checkJobs && <li className="flex items-center gap-2 text-muted"><span className="h-4 w-4" /> Checking Google Jobs for who is hiring</li>}
            <li className="flex items-center gap-2 text-muted"><span className="h-4 w-4" /> {s.enrich ? `Reading their websites for emails, phones${s.details !== false ? ', services' : ''}${s.checkHiring !== false ? ' and hiring' : ''}` : 'Done'}</li>
          </ol>
          <p className="mt-3 text-xs text-muted">This usually takes 10 to 60 seconds. You can leave this page; the search keeps running and stays in your searches.</p>
          {s.error && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">Retrying: {s.error}</p>}
        </div>
      </div>
    </Card>
  );
}

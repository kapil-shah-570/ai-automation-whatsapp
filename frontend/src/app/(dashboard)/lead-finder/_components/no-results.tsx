import { Pencil, SearchX } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import type { LeadSearch } from '../_lib/types';

/** A finished search that found nothing (or failed), with tips to change it. */
export function NoResults({ s, onEdit }: { s: LeadSearch; onEdit?: () => void }) {
  return (
    <Card className="p-8 text-center">
      <SearchX className="mx-auto h-10 w-10 text-muted" />
      <h2 className="mt-3 font-semibold">{s.status === 'failed' ? 'The search did not work' : `No businesses found for “${s.keyword}” near ${s.location}`}</h2>
      {s.error && <p className="mx-auto mt-2 max-w-lg text-sm text-red-600">{s.error}</p>}
      <ul className="mx-auto mt-3 max-w-md list-disc text-left text-sm text-muted">
        <li>Use a bigger distance (10 or 25 km).</li>
        <li>Try a more general word, e.g. “restaurant” instead of a dish.</li>
        <li>Write the place as area, city, country.</li>
        <li>With a Google Places or SerpAPI key you usually get more results.</li>
      </ul>
      {onEdit && <Button className="mt-4" onClick={onEdit}><Pencil className="h-4 w-4" /> Change the search</Button>}
    </Card>
  );
}

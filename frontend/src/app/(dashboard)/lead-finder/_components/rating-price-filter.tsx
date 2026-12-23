import { Input, Select } from '@/components/ui';

/** Minimum rating, minimum reviews and maximum price. */
export function RatingPriceFilter({ p, setFilter }: { p: Record<string, unknown>; setFilter: (patch: Record<string, unknown>) => void }) {
  return (
    <div className="w-56 space-y-2 p-1 text-sm">
      <label className="block">Rating at least
        <Select className="mt-1" value={String(p.minRating ?? '')} onChange={(e) => setFilter({ minRating: e.target.value || undefined })}>
          <option value="">Any</option>{[3, 3.5, 4, 4.5].map((r) => <option key={r} value={r}>{r}★</option>)}
        </Select>
      </label>
      <label className="block">Reviews at least
        <Input className="mt-1" type="number" min={0} value={String(p.minReviews ?? '')} onChange={(e) => setFilter({ minReviews: e.target.value || undefined })} />
      </label>
      <label className="block">Price at most
        <Select className="mt-1" value={String(p.maxPrice ?? '')} onChange={(e) => setFilter({ maxPrice: e.target.value || undefined })}>
          <option value="">Any</option><option value="1">$ (cheap)</option><option value="2">$$</option><option value="3">$$$</option>
        </Select>
      </label>
      <p className="text-xs text-muted">Free map results usually have no ratings or prices.</p>
    </div>
  );
}

import { formatNumber } from '@/lib/utils';
import type { SenderReport } from './types';

/** Today's sending limit of a sender and how many days a send will take. */
export function CapacityLine({ capacity, audience }: { capacity: SenderReport['capacity']; audience?: number }) {
  if (capacity.dailyCap === null) return <p className="text-xs text-muted">No daily limit on this sender{capacity.sentToday ? ` · ${formatNumber(capacity.sentToday)} bulk emails sent today` : ''}.</p>;
  return (
    <p className="text-xs text-muted">
      Today&apos;s limit: <b className="text-default">{formatNumber(capacity.dailyCap)}</b> ({capacity.reason}) · {formatNumber(capacity.sentToday)} sent, {formatNumber(capacity.remainingToday ?? 0)} left.
      {audience && capacity.daysNeeded && capacity.daysNeeded > 1 ? <> Sending to {formatNumber(audience)} people will take about <b className="text-default">{capacity.daysNeeded} days</b>; the rest go out automatically each day.</> : null}
    </p>
  );
}

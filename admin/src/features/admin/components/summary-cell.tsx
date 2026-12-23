import { formatNumber, formatPercent } from '@/lib/utils';
import type { SendSummary } from '../lib/types';

/** "1,240 · 96% delivered" style cell. */
export const SummaryCell = ({ s, readLabel = 'read' }: { s: SendSummary; readLabel?: string }) => {
  if (!s.total) return <span className="text-muted">—</span>;
  return (
    <div className="whitespace-nowrap">
      <p className="font-medium tabular-nums">{formatNumber(s.total)}</p>
      <p className="text-xs text-muted">
        {formatPercent(s.delivered / s.total, 0)} delivered · {formatNumber(s.read)} {readLabel}
        {s.failed > 0 && <span className="text-red-600"> · {formatNumber(s.failed)} failed</span>}
      </p>
    </div>
  );
};

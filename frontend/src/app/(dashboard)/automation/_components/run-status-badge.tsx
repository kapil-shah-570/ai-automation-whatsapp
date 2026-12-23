import { Badge } from '@/components/ui';
import { RUN_LABELS, RUN_TONES } from '../_lib/run-status';

/** Status of a whole workflow run. */
export const RunStatusBadge = ({ status }: { status: string }) => (
  <Badge tone={RUN_TONES[status as keyof typeof RUN_TONES] ?? 'gray'}>{RUN_LABELS[status] ?? status}</Badge>
);

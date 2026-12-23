import { Badge } from '@/components/ui';
import { STEP_TONES } from '../_lib/run-status';

/** Status of one step inside a run. */
export const StepStatusBadge = ({ status }: { status: string }) => <Badge tone={STEP_TONES[status as keyof typeof STEP_TONES] ?? 'gray'}>{status}</Badge>;

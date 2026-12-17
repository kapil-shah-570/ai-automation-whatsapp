import { Badge } from '@/components/ui';

const TONES = { running: 'blue', waiting: 'yellow', waiting_approval: 'purple', completed: 'green', failed: 'red', cancelled: 'gray' } as const;
const LABELS: Record<string, string> = { running: 'Running', waiting: 'Waiting', waiting_approval: 'Awaiting approval', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled' };

export const RunStatusBadge = ({ status }: { status: string }) => (
  <Badge tone={TONES[status as keyof typeof TONES] ?? 'gray'}>{LABELS[status] ?? status}</Badge>
);

const STEP_TONES = { success: 'green', failed: 'red', skipped: 'gray', waiting: 'yellow', running: 'blue' } as const;
export const StepStatusBadge = ({ status }: { status: string }) => <Badge tone={STEP_TONES[status as keyof typeof STEP_TONES] ?? 'gray'}>{status}</Badge>;

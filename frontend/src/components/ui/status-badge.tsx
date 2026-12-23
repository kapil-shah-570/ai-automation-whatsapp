import { titleCase } from '@/lib/utils';
import { Badge, type Tone } from './badge';

const STATUS_TONES: Record<string, Tone> = {
  active: 'green', completed: 'green', sent: 'blue', delivered: 'green', read: 'green', approved: 'green', published: 'green', connected: 'green', success: 'green', succeeded: 'green', qualified: 'green', customer: 'green', ready: 'green',
  failed: 'red', error: 'red', rejected: 'red', bounced: 'red', disabled: 'red', cancelled: 'gray', canceled: 'gray', lost: 'red', opted_out: 'red', expired: 'red',
  pending: 'yellow', queued: 'yellow', scheduled: 'blue', running: 'blue', processing: 'blue', sending: 'blue', in_progress: 'blue', revision_requested: 'yellow', pending_approval: 'yellow', waiting: 'yellow', escalated: 'purple', human: 'purple',
  opened: 'green', blocked: 'yellow', changes_requested: 'yellow',
  draft: 'gray', new: 'blue', contacted: 'yellow', paused: 'gray', archived: 'gray', disconnected: 'gray', open: 'blue', closed: 'gray',
};

/** Badge coloured by a record's status (sent, failed, pending…). */
export const StatusBadge = ({ status }: { status?: string }) => <Badge tone={STATUS_TONES[status ?? ''] ?? 'gray'}>{titleCase(status ?? 'unknown')}</Badge>;

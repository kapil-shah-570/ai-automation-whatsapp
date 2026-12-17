import { cn, titleCase } from '@/lib/utils';

type Tone = 'gray' | 'green' | 'red' | 'yellow' | 'blue' | 'purple';
const tones: Record<Tone, string> = {
  gray: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  green: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  red: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  yellow: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  purple: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300',
};
export const Badge = ({ tone = 'gray', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) => (
  <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', tones[tone], className)}>{children}</span>
);

const STATUS_TONES: Record<string, Tone> = {
  active: 'green', completed: 'green', sent: 'blue', delivered: 'green', read: 'green', approved: 'green', published: 'green', connected: 'green', success: 'green', succeeded: 'green', qualified: 'green', customer: 'green', ready: 'green',
  failed: 'red', error: 'red', rejected: 'red', bounced: 'red', disabled: 'red', cancelled: 'gray', canceled: 'gray', lost: 'red', opted_out: 'red', expired: 'red',
  pending: 'yellow', queued: 'yellow', scheduled: 'blue', running: 'blue', processing: 'blue', sending: 'blue', in_progress: 'blue', revision_requested: 'yellow', pending_approval: 'yellow', waiting: 'yellow', escalated: 'purple', human: 'purple',
  opened: 'green', blocked: 'yellow', changes_requested: 'yellow',
  draft: 'gray', new: 'blue', contacted: 'yellow', paused: 'gray', archived: 'gray', disconnected: 'gray', open: 'blue', closed: 'gray',
};
export const StatusBadge = ({ status }: { status?: string }) => <Badge tone={STATUS_TONES[status ?? ''] ?? 'gray'}>{titleCase(status ?? 'unknown')}</Badge>;

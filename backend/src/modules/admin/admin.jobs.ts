import { registerProcessor } from '../../queue/registry';
import { getQueue, QUEUES } from '../../queue/queues';
import { backfillUsage, rollupRecentUsage } from './usage.service';

export const registerAdminJobs = () => {
  registerProcessor(QUEUES.analytics, 'usage-rollup', () => rollupRecentUsage());
  registerProcessor(QUEUES.analytics, 'usage-backfill', (job) => backfillUsage((job.data as { organizationId: string }).organizationId));
};
/** Daily usage records: recent days refreshed every hour (delivery and read receipts keep arriving). */
export const scheduleAdminJobs = () => getQueue(QUEUES.analytics).upsertJobScheduler('usage-rollup', { every: 60 * 60_000 }, { name: 'usage-rollup', data: {} });

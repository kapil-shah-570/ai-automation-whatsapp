import { registerProcessor } from '../../queue/registry';
import { getQueue, QUEUES } from '../../queue/queues';
import { withSameKey } from '../integrations/key-guard';
import { registerSocialProviders } from './social.providers';
import { publishPost, syncMetrics } from './social.service';

export const registerSocialJobs = () => {
  registerSocialProviders();
  registerProcessor(QUEUES.social, 'publish', publishPost as never);
  registerProcessor(QUEUES.social, 'metrics-sync', withSameKey(syncMetrics));
};
export const scheduleSocialJobs = () => getQueue(QUEUES.social).upsertJobScheduler('social-metrics', { pattern: '15 */6 * * *' }, { name: 'metrics-sync', data: {} });

import { registerProcessor } from '../../queue/registry';
import { getQueue, QUEUES } from '../../queue/queues';
import { withSameKey } from '../integrations/key-guard';
import { refreshAllInsights, refreshInsights } from './insights.service';

export const registerInsightJobs = () => {
  registerProcessor(QUEUES.analytics, 'insights-refresh-all', withSameKey(refreshAllInsights));
  registerProcessor(QUEUES.analytics, 'insights-refresh', (job) => refreshInsights((job.data as { organizationId: string }).organizationId));
};
/** Daily refresh at 03:30 UTC (platform engagement numbers settle within a day). */
export const scheduleInsightJobs = () => getQueue(QUEUES.analytics).upsertJobScheduler('insights-refresh-all', { pattern: '30 3 * * *' }, { name: 'insights-refresh-all', data: {} });

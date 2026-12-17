import { registerProcessor } from '../../queue/registry';
import { getQueue, QUEUES } from '../../queue/queues';
import { dispatchCampaign, finalizeRunningCampaigns, releaseHeldMessages } from './campaigns.service';

export const registerCampaignJobs = () => {
  registerProcessor(QUEUES.campaigns, 'dispatch', (job) => dispatchCampaign(job.data as { organizationId: string; campaignId: string }));
  registerProcessor(QUEUES.campaigns, 'finalize', () => finalizeRunningCampaigns());
  registerProcessor(QUEUES.campaigns, 'release-held', (job) => releaseHeldMessages(job.data as { organizationId: string; campaignId: string }));
};
export const scheduleCampaignJobs = () => getQueue(QUEUES.campaigns).upsertJobScheduler('campaign-finalize', { every: 60_000 }, { name: 'finalize', data: {} });

import type { Job } from 'bullmq';
import { registerProcessor } from '../../queue/registry';
import { QUEUES } from '../../queue/queues';
import { processScheduleTick, processStep, processTrigger, registerAutomationSubscriptions, type StepJob, type TriggerEvent } from './automation.engine';
import { registerN8nProvider } from './webhook.client';

export const registerAutomationJobs = () => {
  registerN8nProvider();
  registerProcessor(QUEUES.workflows, 'trigger', (job) => processTrigger(job.data as TriggerEvent));
  registerProcessor(QUEUES.workflows, 'step', (job, token) => processStep(job as Job<StepJob>, token));
  registerProcessor(QUEUES.workflows, 'schedule-tick', (job) => processScheduleTick(job as Job<{ organizationId: string; workflowId: string }>));
};
export { registerAutomationSubscriptions };

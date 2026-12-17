import { registerProcessor } from '../../queue/registry';
import { getQueue, QUEUES } from '../../queue/queues';
import { pollAllMailboxes, pollMailbox } from './email-inbound';
import { registerMailboxProvider } from './mailbox.provider';
import { deliverEmail } from './email.service';
import { processEmailWebhook } from './email.webhooks';
import { registerEmailProviders } from './email.providers';

export const registerEmailJobs = () => {
  registerEmailProviders();
  registerMailboxProvider();
  registerProcessor(QUEUES.email, 'mailbox-poll-all', () => pollAllMailboxes());
  registerProcessor(QUEUES.email, 'mailbox-poll', (job) => { const d = job.data as { organizationId: string; accountKey: string }; return pollMailbox(d.organizationId, d.accountKey); });
  registerProcessor(QUEUES.email, 'send', deliverEmail);
  registerProcessor(QUEUES.email, 'webhook', (job) => processEmailWebhook(job.data as Parameters<typeof processEmailWebhook>[0]));
};

/** Check support mailboxes for new customer emails every minute. */
export const scheduleEmailJobs = () => getQueue(QUEUES.email).upsertJobScheduler('mailbox-poll-all', { every: 60_000 }, { name: 'mailbox-poll-all', data: {} });

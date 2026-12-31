import { registerProcessor } from '../../queue/registry';
import { getQueue, QUEUES } from '../../queue/queues';
import { pollAllMailboxes, pollMailbox } from './receiving/email-inbound';
import { registerMailboxProvider } from './providers/mailbox';
import { withSameKey } from '../integrations/key-guard';
import { checkWaitingContacts } from './health/contact-check.service';
import { deliverEmail } from './sending/email.service';
import { processEmailWebhook } from './tracking/email.webhooks';
import { registerEmailProviders } from './providers/email.providers';

export const registerEmailJobs = () => {
  registerEmailProviders();
  registerMailboxProvider();
  registerProcessor(QUEUES.inbox, 'mailbox-poll-all', withSameKey(pollAllMailboxes));
  registerProcessor(QUEUES.inbox, 'mailbox-poll', (job) => { const d = job.data as { organizationId: string; accountKey: string }; return pollMailbox(d.organizationId, d.accountKey); });
  registerProcessor(QUEUES.email, 'send', deliverEmail);
  registerProcessor(QUEUES.scheduled, 'contact-check', checkWaitingContacts);
  // Inbox checks queued on the email queue before they moved to the inbox queue: still handled, so none fails.
  registerProcessor(QUEUES.email, 'mailbox-poll', (job) => { const d = job.data as { organizationId: string; accountKey: string }; return pollMailbox(d.organizationId, d.accountKey); });
  registerProcessor(QUEUES.email, 'mailbox-poll-all', withSameKey(pollAllMailboxes));
  registerProcessor(QUEUES.email, 'webhook', (job) => processEmailWebhook(job.data as Parameters<typeof processEmailWebhook>[0]));
};

/** How often support mailboxes are checked for new customer emails. */
export const MAILBOX_POLL_MS = 30_000;

/** Check support mailboxes every 30 seconds, on the inbox queue (older versions polled from the email queue: removed here). */
export const scheduleEmailJobs = async () => {
  await getQueue(QUEUES.email).removeJobScheduler('mailbox-poll-all').catch(() => undefined);
  await getQueue(QUEUES.scheduled).upsertJobScheduler('contact-check', { every: 5 * 60_000 }, { name: 'contact-check', data: {} });
  return getQueue(QUEUES.inbox).upsertJobScheduler('mailbox-poll-all', { every: MAILBOX_POLL_MS }, { name: 'mailbox-poll-all', data: {} });
};

import { registerProcessor } from '../../queue/registry';
import { QUEUES } from '../../queue/queues';
import { sendSystemEmail } from '../../common/mailer/system-mailer';
import { bus } from '../../events/bus';
import { notify } from './notifications.service';

export const registerNotificationJobs = () => {
  registerProcessor<{ to: string; subject: string; html: string; text?: string }>(QUEUES.notifications, 'email', async (job) => {
    const r = await sendSystemEmail(job.data.to, job.data.subject, job.data.html, job.data.text);
    if (r.error) throw new Error(`System email failed: ${r.error}`); // retried by the queue
    return { delivered: r.delivered };
  });
};

/** Event subscriptions that raise notifications. Registered in the process that emits events (API and worker). */
export const registerNotificationSubscriptions = () => {
  bus.on('job.dead_lettered', async (e) => {
    // A failed alert email must never raise another alert: that alert would fail too, and so on without end.
    if (!e.organizationId || e.queue === QUEUES.notifications) return;
    await notify({
      organizationId: e.organizationId, category: 'failures', severity: 'error',
      title: `Background job failed: ${e.queue}/${e.jobName}`, body: e.error.slice(0, 500), link: '/settings?tab=jobs',
      permission: 'settings:manage', 
      // The same kind of job can fail every few seconds: one alert a day. Settings → Background jobs lists every failure.
      dedupeKey: `dlq-${e.queue}-${e.jobName}-${new Date().toISOString().slice(0, 10)}`,
    });
  });
  bus.on('conversation.escalated', async (e) => {
    await notify({
      organizationId: e.organizationId, category: 'conversations', severity: 'warning',
      title: 'Conversation needs a human', body: e.reason, link: `/conversations?id=${e.conversationId}`,
      permission: 'conversations:reply', dedupeKey: `esc-${e.conversationId}-${Math.floor(Date.now() / 3600_000)}`,
    });
  });
};

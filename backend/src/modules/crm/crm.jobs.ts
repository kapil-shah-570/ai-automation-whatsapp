import { registerProcessor } from '../../queue/registry';
import { QUEUES, getQueue } from '../../queue/queues';
import { sendDueReminders } from './crm.service';

export const registerCrmJobs = () => {
  registerProcessor(QUEUES.scheduled, 'task-reminders', () => sendDueReminders());
};
export const scheduleCrmJobs = async () => {
  await getQueue(QUEUES.scheduled).upsertJobScheduler('task-reminders', { every: 5 * 60_000 }, { name: 'task-reminders', data: {} });
};

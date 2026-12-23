import { DelayedError, type Job } from 'bullmq';
import { enqueue, type QueueName } from './queues';

/**
 * Puts the running job back in its queue to run at `at`, without using up one of its retry attempts. The job keeps its
 * id (so pausing/resuming a campaign still sees it). `patch` is merged into the job data.
 * Without a lock token (called outside a worker) the work continues in a fresh job instead.
 */
export const delayJob = async <T extends object>(queue: QueueName, idPrefix: string, job: Job<T>, token: string | undefined, at: number, patch: Partial<T> = {}) => {
  if (token) {
    await job.updateData({ ...job.data, ...patch });
    await job.moveToDelayed(at, token);
    throw new DelayedError();
  }
  await enqueue(queue, job.name, { ...job.data, ...patch }, { idempotencyKey: `${idPrefix}-t${at}`, delay: Math.max(0, at - Date.now()), priority: job.opts.priority });
  return { delayedUntil: new Date(at) };
};

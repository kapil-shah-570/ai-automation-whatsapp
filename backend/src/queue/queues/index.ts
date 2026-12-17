import { Queue, type JobsOptions } from 'bullmq';
import { createBullConnection } from '../connection';

export const QUEUES = {
  imports: 'imports',
  whatsapp: 'whatsapp',
  email: 'email',
  campaigns: 'campaigns',
  ai: 'ai',
  social: 'social',
  workflows: 'workflows',
  notifications: 'notifications',
  scheduled: 'scheduled',
  analytics: 'analytics',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Per-queue retry/backoff/timeout/concurrency policy. */
export const QUEUE_POLICIES: Record<QueueName, { attempts: number; backoffMs: number; concurrency: number; timeoutMs: number; limiter?: { max: number; duration: number } }> = {
  imports: { attempts: 2, backoffMs: 10_000, concurrency: 2, timeoutMs: 30 * 60_000 },
  whatsapp: { attempts: 5, backoffMs: 5_000, concurrency: 10, timeoutMs: 30_000, limiter: { max: 60, duration: 1000 } },
  email: { attempts: 5, backoffMs: 10_000, concurrency: 10, timeoutMs: 60_000, limiter: { max: 20, duration: 1000 } },
  campaigns: { attempts: 3, backoffMs: 15_000, concurrency: 2, timeoutMs: 15 * 60_000 },
  ai: { attempts: 3, backoffMs: 5_000, concurrency: 4, timeoutMs: 10 * 60_000 },
  social: { attempts: 4, backoffMs: 30_000, concurrency: 3, timeoutMs: 120_000 },
  workflows: { attempts: 3, backoffMs: 5_000, concurrency: 10, timeoutMs: 120_000 },
  notifications: { attempts: 3, backoffMs: 5_000, concurrency: 10, timeoutMs: 30_000 },
  scheduled: { attempts: 2, backoffMs: 30_000, concurrency: 2, timeoutMs: 10 * 60_000 },
  analytics: { attempts: 2, backoffMs: 30_000, concurrency: 1, timeoutMs: 10 * 60_000 },
};

const queues = new Map<QueueName, Queue>();

export const getQueue = (name: QueueName): Queue => {
  let q = queues.get(name);
  if (!q) {
    const p = QUEUE_POLICIES[name];
    q = new Queue(name, {
      connection: createBullConnection(),
      defaultJobOptions: {
        attempts: p.attempts,
        backoff: { type: 'exponential', delay: p.backoffMs },
        removeOnComplete: { age: 7 * 86400, count: 5000 },
        removeOnFail: { age: 30 * 86400 },
      },
    });
    queues.set(name, q);
  }
  return q;
};

/**
 * Enqueue a job. Pass `idempotencyKey` to dedupe: BullMQ ignores a job whose id already exists.
 * (Custom job ids cannot contain ':' so we normalise.)
 */
export const enqueue = async <T extends object>(name: QueueName, jobName: string, data: T, opts: JobsOptions & { idempotencyKey?: string } = {}) => {
  const { idempotencyKey, ...rest } = opts;
  return getQueue(name).add(jobName, data, { ...rest, ...(idempotencyKey ? { jobId: idempotencyKey.replace(/:/g, '_') } : {}) });
};

export const allQueues = () => (Object.values(QUEUES) as QueueName[]).map(getQueue);
export const closeQueues = async () => {
  await Promise.allSettled([...queues.values()].map((q) => q.close()));
  queues.clear();
};

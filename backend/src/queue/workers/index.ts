import { Worker, type Job } from 'bullmq';
import { createBullConnection } from '../connection';
import { QUEUE_POLICIES, type QueueName } from '../queues';
import { getProcessor, registeredQueues } from '../registry';
import { FailedJobModel } from '../dead-letter.model';
import { logger } from '../../common/logger';
import { bus } from '../../events/bus';

const workers: Worker[] = [];

const withTimeout = <T>(p: Promise<T>, ms: number, label: string) =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Job timed out after ${ms}ms (${label})`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });

/**
 * A job that ran out of time is retried, but its first run cannot be stopped and may still finish. The retry joins that
 * run instead of starting a second one: with a slow mail server the same email could otherwise go out twice.
 */
const running = new Map<string, Promise<unknown>>();
export const runOnce = (key: string, start: () => Promise<unknown>) => {
  const active = running.get(key);
  if (active) return active;
  const p = start().finally(() => running.delete(key));
  running.set(key, p);
  return p;
};

/** Start one BullMQ worker per queue that has registered processors. */
export const startWorkers = (only?: QueueName[]) => {
  for (const name of registeredQueues()) {
    if (only && !only.includes(name)) continue;
    const policy = QUEUE_POLICIES[name];
    const worker = new Worker(
      name,
      async (job: Job, token?: string) => {
        const fn = getProcessor(name, job.name);
        if (!fn) throw new Error(`No processor registered for ${name}/${job.name}`);
        return withTimeout(runOnce(`${name}/${job.id}`, async () => fn(job, token)), policy.timeoutMs, `${name}/${job.name}`);
      },
      { connection: createBullConnection(), concurrency: policy.concurrency, limiter: policy.limiter },
    );
    worker.on('failed', async (job, err) => {
      if (!job) return;
      const exhausted = job.attemptsMade >= (job.opts.attempts ?? 1) || err.name === 'UnrecoverableError';
      logger.warn({ queue: name, job: job.name, id: job.id, attempt: job.attemptsMade, exhausted, err: err.message }, 'Job failed');
      if (!exhausted) return;
      try {
        const orgId = (job.data as { organizationId?: string })?.organizationId;
        const rec = await FailedJobModel.create({
          organizationId: orgId, queue: name, jobName: job.name, jobId: String(job.id), data: job.data,
          error: err.message, stack: err.stack?.slice(0, 4000), attemptsMade: job.attemptsMade,
        });
        bus.emit('job.dead_lettered', { organizationId: orgId, queue: name, jobName: job.name, failedJobId: String(rec._id), error: err.message });
      } catch (e) {
        logger.error({ e }, 'Failed to record dead-letter job');
      }
    });
    worker.on('error', (err) => logger.error({ err, queue: name }, 'Worker error'));
    workers.push(worker);
    logger.info({ queue: name, concurrency: policy.concurrency }, 'Worker started');
  }
  return workers;
};

export const stopWorkers = async () => {
  await Promise.allSettled(workers.splice(0).map((w) => w.close()));
};

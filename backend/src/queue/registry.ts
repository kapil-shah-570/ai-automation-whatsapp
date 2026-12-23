import type { Job } from 'bullmq';
import type { QueueName } from './queues';

/** `token` is the worker's lock token: needed to move the running job (e.g. job.moveToDelayed). */
export type Processor<T = any> = (job: Job<T>, token?: string) => Promise<unknown>; // eslint-disable-line @typescript-eslint/no-explicit-any
const registry = new Map<QueueName, Map<string, Processor>>();

/** Modules register job processors here; the worker process dispatches by queue + job name. */
export const registerProcessor = <T>(queue: QueueName, jobName: string, fn: Processor<T>) => {
  if (!registry.has(queue)) registry.set(queue, new Map());
  registry.get(queue)!.set(jobName, fn as Processor);
};
export const getProcessor = (queue: QueueName, jobName: string) => registry.get(queue)?.get(jobName);
export const registeredQueues = () => [...registry.keys()];
export const registeredJobs = () => [...registry.entries()].map(([q, m]) => ({ queue: q, jobs: [...m.keys()] }));

import { logger } from './common/logger';
import { connectMongo, disconnectMongo } from './database/mongo';
import { closeRedis, redis } from './database/redis';
import { registerAllJobs } from './jobs';
import { startWorkers, stopWorkers } from './queue/workers';
import { closeQueues } from './queue/queues';
import { closeBullConnections } from './queue/connection';
import { checkEncryptionKey } from './modules/integrations/key-guard';
import type { QueueName } from './queue/queues';
import { closeSmtpPools } from './modules/email/providers/smtp';

/** Standalone worker process. WORKER_QUEUES=email,whatsapp limits which queues this process serves. */
const main = async () => {
  await connectMongo();
  await redis().ping();
  await checkEncryptionKey();
  await registerAllJobs({ schedulers: true });
  const only = process.env.WORKER_QUEUES?.split(',').map((s) => s.trim()) as QueueName[] | undefined;
  startWorkers(only);
  logger.info('Worker process started');
  const shutdown = async () => {
    await stopWorkers();
    closeSmtpPools();
    await closeQueues();
    await closeBullConnections();
    await closeRedis();
    await disconnectMongo();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
};
main().catch((err) => {
  logger.fatal({ err }, 'Worker failed to start');
  process.exit(1);
});

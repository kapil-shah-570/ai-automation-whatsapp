import { createApp } from './app';
import { env } from './config/env';
import { logger } from './common/logger';
import { connectMongo, disconnectMongo } from './database/mongo';
import { closeRedis, redis } from './database/redis';
import { registerAllJobs } from './jobs';
import { startWorkers, stopWorkers } from './queue/workers';
import { closeQueues } from './queue/queues';
import { closeBullConnections } from './queue/connection';

const main = async () => {
  await connectMongo();
  await redis().ping();
  await registerAllJobs({ schedulers: env.RUN_WORKERS_IN_API });
  if (env.RUN_WORKERS_IN_API) {
    startWorkers();
    logger.warn('RUN_WORKERS_IN_API=true: workers running inside the API process (development convenience)');
  }
  const server = createApp().listen(env.PORT, () => logger.info(`API listening on :${env.PORT}`));

  const shutdown = async (sig: string) => {
    logger.info({ sig }, 'Shutting down');
    server.close();
    await stopWorkers();
    await closeQueues();
    await closeBullConnections();
    await closeRedis();
    await disconnectMongo();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
};

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start API');
  process.exit(1);
});

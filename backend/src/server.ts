import { createApp } from './app';
import { env, isProd } from './config/env';
import { logger } from './common/logger';
import { connectMongo, disconnectMongo } from './database/mongo';
import { closeRedis, redis } from './database/redis';
import { registerAllJobs } from './jobs';
import { startWorkers, stopWorkers } from './queue/workers';
import { closeSmtpPools } from './modules/email/providers/smtp';
import { closeQueues } from './queue/queues';
import { closeBullConnections } from './queue/connection';
import { checkEncryptionKey } from './modules/integrations/key-guard';
import { ensureEnvAdmin } from './modules/auth/env-admin';
import { moveToNoBulkApproval } from './modules/approvals/approvals.service';

const main = async () => {
  await connectMongo();
  await redis().ping();
  await checkEncryptionKey();
  await ensureEnvAdmin().catch((err) => logger.error({ err }, 'Could not set up the admin account from .env'));
  await moveToNoBulkApproval().then((n) => n && logger.info({ organizations: n }, 'Bulk WhatsApp and email no longer need approval')).catch((err) => logger.error({ err }, 'Could not update approval settings'));
  await registerAllJobs({ schedulers: env.RUN_WORKERS_IN_API });
  if (env.RUN_WORKERS_IN_API) {
    startWorkers();
    logger.warn('RUN_WORKERS_IN_API=true: workers running inside the API process (development convenience)');
  }
  if (isProd) {
    const local = /\/\/(localhost|127\.|0\.0\.0\.0)/;
    for (const [name, value] of [['APP_URL', env.APP_URL], ['API_PUBLIC_URL', env.API_PUBLIC_URL], ['CORS_ORIGINS', env.CORS_ORIGINS]] as const) {
      if (local.test(value)) logger.error(`${name} still points to localhost (${value}): set it to the public https address, or links in emails and logins from the website will break`);
    }
    if (!env.SMTP_HOST) logger.error('SMTP_HOST is not set: signup codes and password reset emails cannot be sent, so nobody can sign up');
  }
  const server = createApp().listen(env.PORT, () => logger.info(`API listening on :${env.PORT}`));

  const shutdown = async (sig: string) => {
    logger.info({ sig }, 'Shutting down');
    server.close();
    await stopWorkers();
    closeSmtpPools();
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

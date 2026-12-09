import IORedis, { type Redis } from 'ioredis';
import { env } from '../config/env';

const conns: Redis[] = [];
/** BullMQ requires maxRetriesPerRequest=null on its connections. */
export const createBullConnection = (): Redis => {
  const c = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });
  conns.push(c);
  return c;
};
export const closeBullConnections = async () => {
  await Promise.allSettled(conns.splice(0).map((c) => c.quit()));
};

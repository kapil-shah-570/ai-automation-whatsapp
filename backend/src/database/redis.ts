import IORedis, { type Redis } from 'ioredis';
import { env } from '../config/env';
import { logger } from '../common/logger';

let client: Redis | null = null;

/** Shared client for caching, rate limiting, locks. BullMQ creates its own connections. */
export const redis = (): Redis => {
  if (!client) {
    client = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: 3, lazyConnect: false });
    client.on('error', (err) => logger.error({ err }, 'Redis error'));
  }
  return client;
};

export const closeRedis = async () => {
  if (client) {
    await client.quit();
    client = null;
  }
};

/** Simple distributed lock (SET NX PX). Returns a release fn or null if not acquired. */
export const acquireLock = async (key: string, ttlMs: number): Promise<(() => Promise<void>) | null> => {
  const token = `${process.pid}-${Date.now()}-${Math.random()}`;
  const ok = await redis().set(`lock:${key}`, token, 'PX', ttlMs, 'NX');
  if (!ok) return null;
  return async () => {
    const script = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
    await redis().eval(script, 1, `lock:${key}`, token);
  };
};

/** Returns true the first time a key is seen within ttl (idempotency guard). */
export const claimOnce = async (key: string, ttlSec = 86400) => (await redis().set(`once:${key}`, '1', 'EX', ttlSec, 'NX')) === 'OK';
/** Frees a claimOnce key early, so the next claim succeeds. */
export const releaseOnce = async (key: string) => { await redis().del(`once:${key}`); };

export const cacheGetOrSet = async <T>(key: string, ttlSec: number, loader: () => Promise<T>): Promise<T> => {
  const hit = await redis().get(`cache:${key}`);
  if (hit) return JSON.parse(hit) as T;
  const val = await loader();
  await redis().set(`cache:${key}`, JSON.stringify(val), 'EX', ttlSec);
  return val;
};

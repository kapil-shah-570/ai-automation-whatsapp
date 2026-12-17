import type { Request, Response } from 'express';
import type { Redis } from 'ioredis';
import IORedis from 'ioredis';
import { redis } from '../database/redis';
import { env } from '../config/env';
import { logger } from '../common/logger';

/**
 * Realtime fan-out via Redis pub/sub so events published by workers reach API instances,
 * which stream them to browsers over Server-Sent Events.
 */
export const publishRealtime = async (organizationId: string, event: string, data: unknown) => {
  try { await redis().publish(`rt:${organizationId}`, JSON.stringify({ event, data })); } catch (err) { logger.warn({ err }, 'realtime publish failed'); }
};

let sub: Redis | null = null;
const clients = new Map<string, Set<Response>>();

const ensureSubscriber = () => {
  if (sub) return;
  sub = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });
  sub.psubscribe('rt:*').catch((err) => logger.error({ err }, 'psubscribe failed'));
  sub.on('pmessage', (_p, channel, message) => {
    const set = clients.get(channel.slice(3));
    if (!set) return;
    const { event, data } = JSON.parse(message) as { event: string; data: unknown };
    for (const res of set) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  });
};

export const sseHandler = (req: Request, res: Response) => {
  ensureSubscriber();
  const orgId = req.auth!.orgId;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  res.write(`event: ready\ndata: {}\n\n`);
  if (!clients.has(orgId)) clients.set(orgId, new Set());
  clients.get(orgId)!.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(ping);
    clients.get(orgId)?.delete(res);
  });
};

export const closeRealtime = async () => { if (sub) { await sub.quit(); sub = null; } };

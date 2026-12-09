import type { Request, RequestHandler } from 'express';
import { redis } from '../database/redis';
import { AppError } from '../common/errors';
import { isTest } from '../config/env';
import { logger } from '../common/logger';

interface Opts { windowSec: number; max: number; prefix: string; key?: (req: Request) => string }

/** Redis fixed-window limiter; shared across API instances. Fails open if Redis is down. */
export const rateLimit =
  ({ windowSec, max, prefix, key }: Opts): RequestHandler =>
  async (req, res, next) => {
    if (isTest && !process.env.TEST_RATE_LIMIT) return next();
    const id = key ? key(req) : req.auth?.userId ?? req.ip ?? 'anon';
    const bucket = Math.floor(Date.now() / 1000 / windowSec);
    const k = `rl:${prefix}:${id}:${bucket}`;
    try {
      const count = await redis().incr(k);
      if (count === 1) await redis().expire(k, windowSec);
      res.setHeader('RateLimit-Limit', String(max));
      res.setHeader('RateLimit-Remaining', String(Math.max(0, max - count)));
      if (count > max) return next(new AppError(429, 'RATE_LIMITED', 'Too many requests, please try again later'));
    } catch (err) {
      logger.warn({ err }, 'Rate limiter unavailable, allowing request');
    }
    next();
  };

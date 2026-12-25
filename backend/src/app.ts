import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import mongoose from 'mongoose';
import swaggerUi from 'swagger-ui-express';
import { env, isProd } from './config/env';
import { logger } from './common/logger';
import { requestId } from './middleware/request-id';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { rateLimit } from './middleware/rate-limit';
import { apiRouter } from './routes';
import { whatsappWebhookRouter } from './modules/webhooks/whatsapp.webhook';
import { redis } from './database/redis';
import { openApiSpec } from './config/openapi';

export const createApp = () => {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');

  app.use(requestId);
  app.use(helmet());
  const origins = env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  // Public workflow hooks (web forms) may be posted from any site, without credentials.
  app.use(cors((req, cb) => cb(null, req.url?.startsWith('/api/v1/hooks/')
    ? { origin: true, credentials: false, methods: ['POST'] }
    : { origin: (o: string | undefined, done: (e: Error | null, allow?: boolean) => void) => done(null, !o || origins.includes(o)), credentials: true })));
  // SSE must not be buffered by compression.
  app.use(compression({ filter: (req, res) => !req.path.endsWith('/realtime/stream') && compression.filter(req, res) }));
  // Keep raw body for webhook signature verification (WhatsApp/Meta X-Hub-Signature-256 etc.)
  app.use(express.json({ limit: '2mb', verify: (req, _res, buf) => { (req as express.Request).rawBody = buf; } }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());
  // Addresses are logged without the query string: it can hold one-time codes, tokens and search text.
  const pathOnly = (req: { url?: string; query?: unknown }) => ({ ...req, url: req.url?.split('?')[0], query: undefined });
  app.use(pinoHttp({ logger, serializers: { req: pathOnly }, customProps: (req) => ({ requestId: (req as express.Request).requestId }), autoLogging: { ignore: (req) => req.url?.startsWith('/health') ?? false } }));

  app.get('/health', (_req, res) => res.json({ status: 'ok', uptime: process.uptime() }));
  app.get('/health/ready', async (_req, res) => {
    const mongo = mongoose.connection.readyState === 1;
    let redisOk = false;
    try { redisOk = (await redis().ping()) === 'PONG'; } catch { redisOk = false; }
    res.status(mongo && redisOk ? 200 : 503).json({ status: mongo && redisOk ? 'ready' : 'degraded', mongo, redis: redisOk });
  });

  // The API reference is for developers: not published on the live site.
  if (!isProd) app.get('/api/docs.json', (_req, res) => res.json(openApiSpec));
  if (!isProd) app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Provider webhooks and public hooks have their own per-route limiters (and nginx limits);
  // the per-IP API limit must not throttle e.g. a burst of WhatsApp delivery statuses from Meta.
  const apiLimiter = rateLimit({ windowSec: 60, max: 600, prefix: 'api' });
  const ownLimiter = /^\/(webhooks|hooks|public)\//;
  app.use('/api/v1', (req, res, next) => (ownLimiter.test(req.path) ? next() : apiLimiter(req, res, next)), apiRouter);
  // Short WhatsApp webhook address (same handler as /api/v1/webhooks/whatsapp, which keeps working).
  app.use('/api/webhooks/whatsapp', whatsappWebhookRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
};

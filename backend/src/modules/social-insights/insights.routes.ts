import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { rateLimit } from '../../middleware/rate-limit';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { audit } from '../audit-logs/audit-logs.service';
import { INSIGHT_PROVIDERS, MEDIA_TYPES } from './insight.models';
import * as svc from './insights.service';

const days = z.coerce.number().int().min(7).max(365).default(60);
const aiLimit = rateLimit({ windowSec: 60, max: 5, prefix: 'ai-ideas', key: (req) => req.auth?.userId ?? req.ip ?? 'anon' });

export const insightsRouter = Router();
insightsRouter.use(authenticate);

insightsRouter.get('/settings', authorize('social:read'), h(async (req, res) => ok(res, await svc.getInsightSettings(req.auth!.orgId))));
insightsRouter.put('/settings', authorize('social:manage'), validate({ body: z.object({ hashtags: z.array(z.string().max(100)).max(50).optional(), competitors: z.array(z.string().max(40)).max(50).optional() }) }), h(async (req, res) => {
  const r = await svc.updateInsightSettings(req.auth!.orgId, req.body);
  await audit(req, 'insights.settings_updated', 'organization', req.auth!.orgId, { hashtags: r.hashtags.length, competitors: r.competitors.length });
  ok(res, r);
}));
insightsRouter.post('/refresh', authorize('social:manage'), h(async (req, res) => ok(res, await svc.requestRefresh(req.auth!.orgId))));
insightsRouter.get('/overview', authorize('social:read'), validate({ query: z.object({ days, provider: z.enum(INSIGHT_PROVIDERS).optional() }) }), h(async (req, res) => ok(res, await svc.insightsOverview(req.auth!.orgId, req.vquery))));
insightsRouter.get('/items', authorize('social:read'), validate({ query: paginationSchema.extend({
  days, source: z.enum(['own', 'competitor', 'hashtag', 'market']).optional(), provider: z.enum(INSIGHT_PROVIDERS).optional(), mediaType: z.enum(MEDIA_TYPES).optional(),
  sourceKey: z.string().max(100).optional(), hashtag: z.string().max(100).optional(), search: z.string().max(100).optional(), sort: z.enum(['score', 'recent', 'likes', 'comments', 'views']).default('score'),
}) }), h(async (req, res) => {
  const r = await svc.listInsightItems(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
insightsRouter.get('/ideas', authorize('social:read'), h(async (req, res) => ok(res, await svc.listIdeaReports(req.auth!.orgId))));
insightsRouter.post('/ideas', authorize('social:manage'), aiLimit, validate({ body: z.object({ platforms: z.array(z.enum(INSIGHT_PROVIDERS)).max(4).optional(), focus: z.string().max(300).optional(), count: z.number().int().min(3).max(10).optional(), days: z.number().int().min(7).max(365).optional() }) }), h(async (req, res) => {
  const r = await svc.generateContentIdeas(req.auth!.orgId, req.auth!.userId, req.body);
  await audit(req, 'insights.ideas_generated', 'social_insight_report', String(r._id));
  created(res, r);
}));

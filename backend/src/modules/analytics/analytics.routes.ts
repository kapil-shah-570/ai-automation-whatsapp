import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { overview } from './analytics.service';

export const analyticsRouter = Router();
analyticsRouter.use(authenticate);
analyticsRouter.get('/overview', authorize('analytics:read'), validate({ query: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }) }), h(async (req, res) => ok(res, await overview(req.auth!.orgId, req.vquery.days))));

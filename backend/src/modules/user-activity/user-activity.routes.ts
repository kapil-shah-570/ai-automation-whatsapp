import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { rateLimit } from '../../middleware/rate-limit';
import { validate } from '../../middleware/validate';
import { recordPage } from './user-activity.service';

export const userActivityRouter = Router();
/** The app reports each page a person opens. Path only: never the query string. */
userActivityRouter.post(
  '/page', authenticate, rateLimit({ windowSec: 60, max: 120, prefix: 'page-view' }),
  validate({ body: z.object({ path: z.string().max(300).regex(/^\/[\w\-./[\]]*$/) }) }),
  (req, res) => { recordPage(req, req.body.path); res.status(204).end(); },
);

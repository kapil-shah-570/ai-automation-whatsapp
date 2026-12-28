import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { PROVIDERS, type Provider } from './integration.model';
import { audit } from '../audit-logs/audit-logs.service';
import { rateLimit } from '../../middleware/rate-limit';
import { detectMailSettings } from '../email/providers/shared/mail-detect';
import * as svc from './integrations.service';

export const integrationsRouter = Router();
integrationsRouter.use(authenticate, authorize('integrations:manage'));
const pP = z.object({ provider: z.enum(PROVIDERS) });
const accQ = z.object({ accountKey: z.string().max(100).optional() });

integrationsRouter.get('/', h(async (req, res) => ok(res, await svc.listIntegrations(req.auth!.orgId))));
integrationsRouter.get('/catalog', (_req, res) => { ok(res, svc.catalog()); });
integrationsRouter.get('/logs', validate({ query: paginationSchema.extend({ provider: z.string().optional() }) }), h(async (req, res) => {
  const r = await svc.listIntegrationLogs(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
/** Finds the mail server settings that belong to an email address (looks only, never logs in). */
integrationsRouter.post('/email/detect', rateLimit({ windowSec: 60, max: 15, prefix: 'mail-detect' }), validate({ body: z.object({ email: z.email().max(254) }) }), h(async (req, res) => ok(res, await detectMailSettings(req.body.email))));
integrationsRouter.put('/:provider', validate({ params: pP, body: z.object({ accountKey: z.string().max(100).optional(), label: z.string().max(100).optional(), credentials: z.record(z.string(), z.unknown()).optional(), config: z.record(z.string(), z.unknown()).optional() }) }), h(async (req, res) => {
  const r = await svc.upsertIntegration(req.auth!.orgId, req.auth!.userId, req.params.provider as Provider, req.body);
  await audit(req, 'integration.connected', 'integration', r.integration.id, { provider: req.params.provider, ok: r.test.ok });
  ok(res, r);
}));
integrationsRouter.post('/:provider/test', validate({ params: pP, query: accQ }), h(async (req, res) => ok(res, await svc.testIntegration(req.auth!.orgId, req.params.provider as Provider, req.vquery.accountKey))));
integrationsRouter.delete('/:provider', validate({ params: pP, query: accQ }), h(async (req, res) => {
  await svc.disconnectIntegration(req.auth!.orgId, req.params.provider as Provider, req.vquery.accountKey);
  await audit(req, 'integration.disconnected', 'integration', undefined, { provider: req.params.provider });
  ok(res, { disconnected: true });
}));

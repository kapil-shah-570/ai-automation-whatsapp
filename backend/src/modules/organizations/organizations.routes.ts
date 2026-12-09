import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { NotFound } from '../../common/errors';
import { OrganizationModel } from './organization.model';
import { audit } from '../audit-logs/audit-logs.service';
import { paginationSchema, pageMeta, toSkip } from '../../common/utils/pagination';

export const organizationsRouter = Router();
organizationsRouter.use(authenticate);

const settingsSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  settings: z
    .object({
      timezone: z.string().max(60).optional(),
      defaultCountry: z.string().length(2).optional(),
      defaultLanguage: z.string().max(10).optional(),
      brand: z.object({
        description: z.string().max(5000), voice: z.string().max(1000), targetAudience: z.string().max(2000),
        objectives: z.string().max(2000), website: z.string().max(300), competitors: z.string().max(3000),
      }).partial().optional(),
      approvals: z.object({
        bulkWhatsapp: z.boolean(), bulkEmail: z.boolean(), socialPublish: z.boolean(), aiPublicContent: z.boolean(),
        promotionalOffers: z.boolean(), sensitiveResponses: z.boolean(),
      }).partial().optional(),
      messaging: z.object({
        maxMessagesPerCustomerPerWeek: z.number().int().min(0).max(100), quietHoursStart: z.number().int().min(0).max(23), quietHoursEnd: z.number().int().min(0).max(23),
      }).partial().optional(),
      ai: z.object({
        autoReplyEnabled: z.boolean(), confidenceThreshold: z.number().min(0).max(1), escalationKeywords: z.array(z.string().max(60)).max(100),
      }).partial().optional(),
    })
    .optional(),
});

/** Flatten nested patch into dotted $set so partial updates don't wipe siblings. */
const flatten = (obj: Record<string, unknown>, prefix = ''): Record<string, unknown> =>
  Object.entries(obj).reduce<Record<string, unknown>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(acc, flatten(v as Record<string, unknown>, key));
    else if (v !== undefined) acc[key] = v;
    return acc;
  }, {});

organizationsRouter.get('/current', h(async (req, res) => {
  const org = await OrganizationModel.findById(req.auth!.orgId).lean();
  if (!org) throw NotFound('Organization');
  ok(res, org);
}));

organizationsRouter.patch('/current', authorize('settings:manage'), validate({ body: settingsSchema }), h(async (req, res) => {
  const org = await OrganizationModel.findByIdAndUpdate(req.auth!.orgId, { $set: flatten(req.body) }, { returnDocument: 'after', runValidators: true }).lean();
  if (!org) throw NotFound('Organization');
  await audit(req, 'organization.updated', 'organization', String(org._id), { fields: Object.keys(flatten(req.body)) });
  ok(res, org);
}));

/** Super admin only: list all organizations (multi-tenant administration). */
organizationsRouter.get('/', validate({ query: paginationSchema }), h(async (req, res) => {
  if (req.auth!.role !== 'super_admin') {
    const org = await OrganizationModel.findById(req.auth!.orgId).lean();
    ok(res, org ? [org] : [], pageMeta({ page: 1, limit: 1 }, org ? 1 : 0));
    return;
  }
  const q = req.vquery;
  const [items, total] = await Promise.all([OrganizationModel.find().sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).lean(), OrganizationModel.countDocuments()]);
  ok(res, items, pageMeta(q, total));
}));

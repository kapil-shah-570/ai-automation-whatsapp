import { Router } from 'express';
import { AI_CHOICES } from '../ai/ai-providers';
import { bus } from '../../events/bus';
import { z } from 'zod';
import { isValidTimezone } from '../../common/utils/timezone';
import { recheckDeferredCampaigns } from '../campaigns/campaigns.service';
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
      timezone: z.string().max(60).refine(isValidTimezone, 'Unknown timezone (use a name like Asia/Kathmandu)').optional(),
      defaultCountry: z.string().length(2).optional(),
      defaultLanguage: z.string().max(10).optional(),
      brand: z.object({
        description: z.string().max(5000), voice: z.string().max(1000), targetAudience: z.string().max(2000),
        objectives: z.string().max(2000), website: z.string().max(300), competitors: z.string().max(3000),
        logoUrl: z.union([z.literal(''), z.string().max(500).regex(/^https:\/\/\S+$/, 'Use an https:// link to the logo image')]), color: z.union([z.literal(''), z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1a5fd0')]),
      }).partial().optional(),
      approvals: z.object({
        bulkWhatsapp: z.boolean(), bulkEmail: z.boolean(), socialPublish: z.boolean(), aiPublicContent: z.boolean(),
        promotionalOffers: z.boolean(), sensitiveResponses: z.boolean(), messageTemplates: z.boolean(),
      }).partial().optional(),
      messaging: z.object({
        maxMessagesPerCustomerPerWeek: z.number().int().min(0).max(100), quietHoursStart: z.number().int().min(0).max(23), quietHoursEnd: z.number().int().min(0).max(23),
      }).partial().optional(),
      ai: z.object({
        autoReplyEnabled: z.boolean(), confidenceThreshold: z.number().min(0).max(1), escalationKeywords: z.array(z.string().max(60)).max(100),
        emailAutoReplyEnabled: z.boolean(), holdingReplyEnabled: z.boolean(), holdingReplyText: z.string().trim().max(500), signature: z.string().trim().max(300),
        provider: z.enum(AI_CHOICES), replyProvider: z.enum(AI_CHOICES), analyzeFirst: z.boolean(), learnFromChats: z.boolean(),
      }).partial().optional(),
      automation: z.object({
        allowedWebhookHosts: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9.-]+(:\d{1,5})?$/, 'Host name only, e.g. hooks.example.com')).max(50),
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
  const changed = Object.keys(flatten(req.body));
  await audit(req, 'organization.updated', 'organization', String(org._id), { fields: changed });
  if (changed.some((k) => k === 'settings.timezone' || k.startsWith('settings.messaging.quietHours'))) await recheckDeferredCampaigns(String(org._id));
  if (changed.some((k) => ['settings.ai.provider', 'settings.ai.replyProvider', 'settings.ai.learnFromChats'].includes(k))) bus.emit('ai.changed', { organizationId: String(org._id) });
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

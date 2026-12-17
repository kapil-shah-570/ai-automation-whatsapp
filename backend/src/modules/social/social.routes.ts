import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { audit } from '../audit-logs/audit-logs.service';
import { POST_STATUSES } from './social-post.model';
import { SOCIAL_PROVIDERS, validateForPlatform } from './social.providers';
import * as svc from './social.service';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idParam = z.object({ id: oid });
const targets = z.array(z.object({ provider: z.enum(SOCIAL_PROVIDERS), accountKey: z.string().min(1).max(100) })).min(1).max(10);
const postBody = z.object({
  text: z.string().max(63206).default(''), mediaUrl: z.string().url().max(2000).optional().or(z.literal('')), link: z.string().url().max(2000).optional().or(z.literal('')),
  targets, scheduledAt: z.coerce.date().optional(),
});

export const socialRouter = Router();
socialRouter.use(authenticate);

socialRouter.get('/accounts', authorize('social:read'), h(async (req, res) => ok(res, await svc.listSocialAccounts(req.auth!.orgId))));
socialRouter.post('/validate', authorize('social:read'), validate({ body: postBody.pick({ text: true, mediaUrl: true, link: true }).extend({ providers: z.array(z.enum(SOCIAL_PROVIDERS)).min(1) }) }), h(async (req, res) => {
  const b = req.body;
  ok(res, Object.fromEntries((b.providers as (typeof SOCIAL_PROVIDERS)[number][]).map((p) => [p, validateForPlatform(p, { text: b.text, mediaUrl: b.mediaUrl || undefined, link: b.link || undefined })])));
}));
socialRouter.get('/posts', authorize('social:read'), validate({ query: paginationSchema.extend({ status: z.enum(POST_STATUSES).optional(), provider: z.enum(SOCIAL_PROVIDERS).optional() }) }), h(async (req, res) => {
  const r = await svc.listPosts(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
socialRouter.post('/posts', authorize('social:manage'), validate({ body: postBody }), h(async (req, res) => {
  const b = req.body;
  const p = await svc.createPost(req.auth!.orgId, req.auth!.userId, { ...b, mediaUrl: b.mediaUrl || undefined, link: b.link || undefined });
  await audit(req, 'social.post_created', 'social_post', String(p._id));
  created(res, p);
}));
socialRouter.post('/posts/from-marketing/:id', authorize('social:manage'), validate({ params: idParam, body: z.object({ targets, mediaUrl: z.string().url().optional(), link: z.string().url().optional(), scheduledAt: z.coerce.date().optional() }) }), h(async (req, res) => {
  const p = await svc.createFromMarketing(req.auth!.orgId, req.auth!.userId, req.params.id as string, req.body.targets, req.body);
  await audit(req, 'social.post_created', 'social_post', String(p._id), { marketingContentId: req.params.id });
  created(res, p);
}));
socialRouter.get('/posts/:id', authorize('social:read'), validate({ params: idParam }), h(async (req, res) => ok(res, await svc.getPost(req.auth!.orgId, req.params.id as string))));
socialRouter.patch('/posts/:id', authorize('social:manage'), validate({ params: idParam, body: postBody.partial() }), h(async (req, res) => ok(res, await svc.updatePost(req.auth!.orgId, req.params.id as string, req.body))));
socialRouter.delete('/posts/:id', authorize('social:manage'), validate({ params: idParam }), h(async (req, res) => {
  await svc.deletePost(req.auth!.orgId, req.params.id as string);
  await audit(req, 'social.post_deleted', 'social_post', req.params.id as string);
  ok(res, { deleted: true });
}));
socialRouter.post('/posts/:id/submit', authorize('social:publish'), validate({ params: idParam, body: z.object({ scheduledAt: z.coerce.date().optional() }) }), h(async (req, res) => {
  const r = await svc.submitPost(req.auth!.orgId, req.params.id as string, req.auth!.userId, req.body);
  await audit(req, r.approvalRequired ? 'social.post_submitted' : 'social.post_scheduled', 'social_post', req.params.id as string);
  ok(res, r);
}));
socialRouter.post('/posts/:id/cancel', authorize('social:publish'), validate({ params: idParam }), h(async (req, res) => {
  const p = await svc.cancelPost(req.auth!.orgId, req.params.id as string);
  await audit(req, 'social.post_cancelled', 'social_post', req.params.id as string);
  ok(res, p);
}));
socialRouter.get('/calendar', authorize('social:read'), validate({ query: z.object({ from: z.coerce.date(), to: z.coerce.date() }).refine((q) => q.to.getTime() - q.from.getTime() <= 100 * 86_400_000, 'Range too large (max 100 days)') }), h(async (req, res) => {
  ok(res, await svc.calendar(req.auth!.orgId, req.vquery.from, req.vquery.to));
}));
socialRouter.get('/analytics', authorize('analytics:read'), validate({ query: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }) }), h(async (req, res) => ok(res, await svc.socialAnalytics(req.auth!.orgId, req.vquery.days))));

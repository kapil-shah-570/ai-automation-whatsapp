import { Types } from 'mongoose';
import { UnrecoverableError, type Job } from 'bullmq';
import { SocialPostModel } from './social-post.model';
import { SOCIAL_CLIENTS, SOCIAL_PROVIDERS, SocialApiError, validateForPlatform, type SocialProvider } from './social.providers';
import { IntegrationModel } from '../integrations/integration.model';
import { getIntegration, logIntegration, markIntegrationError } from '../integrations/integrations.service';
import { approvalRequired, cancelApprovalsFor, registerApprovalHandler, requestApproval } from '../approvals/approvals.service';
import { approvedVersion, markUsed } from '../ai-marketing/marketing.service';
import { CampaignModel } from '../campaigns/campaign.model';
import { enqueue, getQueue, QUEUES } from '../../queue/queues';
import { notify } from '../notifications/notifications.service';
import { publishRealtime } from '../../events/realtime';
import { BadRequest, Conflict, NotFound, Unprocessable } from '../../common/errors';
import { pageMeta, toSkip } from '../../common/utils/pagination';
import { logger } from '../../common/logger';

const EDITABLE = ['draft', 'changes_requested', 'rejected', 'failed'];

export const listSocialAccounts = async (orgId: string) => {
  const docs = await IntegrationModel.find({ organizationId: orgId, provider: { $in: SOCIAL_PROVIDERS } }).sort({ provider: 1 }).lean();
  return docs.map((d) => ({ provider: d.provider, accountKey: d.accountKey, label: d.label || ((d.config as { verified?: { name?: string; username?: string } })?.verified?.name ?? (d.config as { verified?: { username?: string } })?.verified?.username ?? d.accountKey), status: d.status, tokenExpiresAt: d.tokenExpiresAt, lastError: d.lastError }));
};

interface PostInput { text: string; mediaUrl?: string; link?: string; targets: { provider: SocialProvider; accountKey: string }[]; scheduledAt?: Date; marketingContentId?: string }

const resolveTargets = async (orgId: string, targets: PostInput['targets']) => {
  const accounts = await listSocialAccounts(orgId);
  return targets.map((t) => {
    const a = accounts.find((x) => x.provider === t.provider && x.accountKey === t.accountKey);
    if (!a) throw BadRequest(`${t.provider} account "${t.accountKey}" is not connected`);
    if (a.status !== 'connected') throw Unprocessable(`${t.provider} account "${a.label}" needs attention: ${a.lastError ?? a.status}`);
    return { provider: t.provider, accountKey: t.accountKey, accountLabel: a.label, status: 'pending' as const };
  });
};

const validateAll = (input: { text: string; mediaUrl?: string | null; link?: string | null }, targets: { provider: string }[]) => {
  const errors = [...new Set(targets.flatMap((t) => validateForPlatform(t.provider as SocialProvider, { text: input.text, mediaUrl: input.mediaUrl ?? undefined, link: input.link ?? undefined }).map((e) => `${t.provider}: ${e}`)))];
  if (errors.length) throw Unprocessable('Post does not meet platform requirements', { errors });
};

export const createPost = async (orgId: string, userId: string, input: PostInput) => {
  const targets = await resolveTargets(orgId, input.targets);
  validateAll(input, targets);
  if (input.marketingContentId) await approvedVersion(orgId, input.marketingContentId); // must be approved
  const post = await new SocialPostModel({ ...input, targets, organizationId: orgId, createdBy: userId, status: 'draft' }).save();
  return post.toObject();
};

/** Creates a draft post from approved marketing content (text + hashtags + CTA). */
export const createFromMarketing = async (orgId: string, userId: string, contentId: string, targets: PostInput['targets'], extra: { mediaUrl?: string; link?: string; scheduledAt?: Date }) => {
  const { content, version } = await approvedVersion(orgId, contentId);
  if (!['social_post', 'offer', 'ad_copy'].includes(content.type)) throw BadRequest('Only social post, offer or ad copy content can be posted');
  const text = [version.body, version.cta, version.hashtags?.join(' ')].filter(Boolean).join('\n\n');
  const post = await createPost(orgId, userId, { text, ...extra, targets, marketingContentId: contentId });
  await markUsed(contentId, 'social_post', String(post._id));
  return post;
};

export const updatePost = async (orgId: string, id: string, patch: Partial<PostInput>) => {
  const post = await SocialPostModel.findOne({ _id: id, organizationId: orgId });
  if (!post) throw NotFound('Post');
  if (!EDITABLE.includes(post.status)) throw Conflict(`Post cannot be edited while ${post.status}`);
  if (patch.targets) post.set('targets', await resolveTargets(orgId, patch.targets));
  for (const k of ['text', 'mediaUrl', 'link', 'scheduledAt'] as const) if (patch[k] !== undefined) post.set(k, patch[k] || undefined);
  validateAll({ text: post.text, mediaUrl: post.mediaUrl, link: post.link }, post.targets);
  post.status = 'draft';
  await post.save();
  return post.toObject();
};

export const deletePost = async (orgId: string, id: string) => {
  const post = await SocialPostModel.findOne({ _id: id, organizationId: orgId });
  if (!post) throw NotFound('Post');
  if (['publishing', 'published', 'partially_published'].includes(post.status)) throw Conflict('Published posts cannot be deleted here; remove them on the platform');
  await cancelApprovalsFor('social_post', id);
  await post.deleteOne();
};

const schedule = async (post: InstanceType<typeof SocialPostModel>) => {
  const delay = post.scheduledAt ? Math.max(0, post.scheduledAt.getTime() - Date.now()) : 0;
  post.status = 'scheduled';
  await post.save();
  await enqueue(QUEUES.social, 'publish', { organizationId: String(post.organizationId), postId: String(post._id) }, { idempotencyKey: `social-${post._id}-${post.updatedAt?.getTime()}`, delay });
};

/** Submit for publishing: approval per policy (socialPublish); content already approved in AI Marketing skips the re-approval only if policy allows. */
export const submitPost = async (orgId: string, id: string, userId: string, opts: { scheduledAt?: Date } = {}) => {
  const post = await SocialPostModel.findOne({ _id: id, organizationId: orgId });
  if (!post) throw NotFound('Post');
  if (!EDITABLE.includes(post.status)) throw Conflict(`Post is ${post.status}`);
  if (opts.scheduledAt) {
    if (opts.scheduledAt.getTime() < Date.now() - 60_000) throw BadRequest('Scheduled time is in the past');
    post.scheduledAt = opts.scheduledAt;
  }
  validateAll({ text: post.text, mediaUrl: post.mediaUrl, link: post.link }, post.targets);
  post.targets.forEach((t) => { if (t.status === 'failed') { t.status = 'pending'; t.error = undefined; } });
  if (await approvalRequired(orgId, 'socialPublish')) {
    const a = await requestApproval({
      organizationId: orgId, type: 'social_post', resourceId: id, requestedBy: userId,
      title: `Social post to ${post.targets.map((t) => t.provider).join(', ')}`, summary: post.scheduledAt ? `Scheduled ${post.scheduledAt.toISOString()}` : 'Publish on approval',
      snapshot: { text: post.text, mediaUrl: post.mediaUrl, link: post.link, targets: post.targets.map((t) => ({ provider: t.provider, account: t.accountLabel })), scheduledAt: post.scheduledAt },
    });
    post.set({ status: 'pending_approval', approvalId: a._id });
    await post.save();
    return { post: post.toObject(), approvalRequired: true };
  }
  post.approvedBy = new Types.ObjectId(userId);
  await schedule(post);
  return { post: post.toObject(), approvalRequired: false };
};

registerApprovalHandler('social_post', async ({ organizationId, resourceId, status, decidedBy }) => {
  const post = await SocialPostModel.findOne({ _id: resourceId, organizationId });
  if (!post || post.status !== 'pending_approval') return;
  if (status === 'approved') { post.approvedBy = new Types.ObjectId(decidedBy); await schedule(post); } else { post.status = status; await post.save(); }
});

export const cancelPost = async (orgId: string, id: string) => {
  const post = await SocialPostModel.findOne({ _id: id, organizationId: orgId });
  if (!post) throw NotFound('Post');
  if (!['pending_approval', 'scheduled'].includes(post.status)) throw Conflict(`Cannot cancel a ${post.status} post`);
  await cancelApprovalsFor('social_post', id);
  const jobs = await getQueue(QUEUES.social).getJobs(['delayed', 'waiting']);
  await Promise.all(jobs.filter((j) => j.data?.postId === id).map((j) => j.remove().catch(() => undefined)));
  post.status = 'cancelled';
  await post.save();
  return post.toObject();
};

/** Job: publish to each pending target; already-published targets are skipped (safe to retry). */
export const publishPost = async (job: Job<{ organizationId: string; postId: string }>) => {
  const post = await SocialPostModel.findOne({ _id: job.data.postId, organizationId: job.data.organizationId });
  if (!post || !['scheduled', 'publishing'].includes(post.status)) return { skipped: post?.status ?? 'missing' };
  post.status = 'publishing';
  await post.save();
  const orgId = job.data.organizationId;
  let retryable: SocialApiError | null = null;
  for (const t of post.targets.filter((x) => x.status === 'pending')) {
    t.attempts = (t.attempts ?? 0) + 1;
    try {
      const integ = await getIntegration(orgId, t.provider as SocialProvider, t.accountKey);
      const r = await SOCIAL_CLIENTS[t.provider as SocialProvider].publish(integ.credentials as never, integ.config as never, { text: post.text, mediaUrl: post.mediaUrl ?? undefined, link: post.link ?? undefined }, { orgId, accountKey: t.accountKey });
      Object.assign(t, { status: 'published', externalId: r.externalId, url: r.url, publishedAt: new Date(), error: undefined });
      await post.save(); // recorded at once, so a restart in the middle never posts to this account twice
      await logIntegration(orgId, t.provider, 'publish', true, r.externalId);
    } catch (err) {
      const e = err instanceof SocialApiError ? err : new SocialApiError((err as Error).message, (err as { code?: string }).code !== 'INTEGRATION_NOT_CONFIGURED');
      await logIntegration(orgId, t.provider, 'publish', false, e.message);
      if (e.authError) await markIntegrationError(orgId, t.provider as SocialProvider, e.message, t.accountKey);
      const lastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (e.retryable && !lastAttempt) { t.error = `${e.message} (will retry)`; retryable = e; } else { t.status = 'failed'; t.error = e.message; }
    }
  }
  const published = post.targets.filter((t) => t.status === 'published').length;
  const failed = post.targets.filter((t) => t.status === 'failed').length;
  if (retryable) { await post.save(); throw retryable; }
  post.status = failed === 0 ? 'published' : published === 0 ? 'failed' : 'partially_published';
  post.publishedAt = published ? new Date() : undefined;
  post.lastError = failed ? post.targets.filter((t) => t.error).map((t) => `${t.provider}: ${t.error}`).join('; ') : undefined;
  await post.save();
  await publishRealtime(orgId, 'social.post', { id: String(post._id), status: post.status });
  if (failed) await notify({ organizationId: orgId, category: 'failures', title: `Social post ${post.status === 'failed' ? 'failed' : 'partially failed'}`, body: post.lastError, link: `/social-media?post=${post._id}`, severity: 'error', permission: 'social:manage' });
  if (post.status === 'failed' && !published) throw new UnrecoverableError(post.lastError ?? 'Publishing failed');
  return { published, failed };
};

export const listPosts = async (orgId: string, q: { page: number; limit: number; status?: string; provider?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.status) filter.status = q.status;
  if (q.provider) filter['targets.provider'] = q.provider;
  const [items, total] = await Promise.all([SocialPostModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('createdBy', 'fullName').lean(), SocialPostModel.countDocuments(filter)]);
  return { items, meta: pageMeta(q, total) };
};

export const getPost = async (orgId: string, id: string) => {
  const p = await SocialPostModel.findOne({ _id: id, organizationId: orgId }).populate('createdBy approvedBy', 'fullName').lean();
  if (!p) throw NotFound('Post');
  return p;
};

/** Unified content calendar: social posts + campaigns in a date range. */
export const calendar = async (orgId: string, from: Date, to: Date) => {
  const [posts, campaigns] = await Promise.all([
    SocialPostModel.find({ organizationId: orgId, status: { $ne: 'cancelled' }, $or: [{ scheduledAt: { $gte: from, $lte: to } }, { publishedAt: { $gte: from, $lte: to } }, { scheduledAt: null, createdAt: { $gte: from, $lte: to } }] }).select('text status scheduledAt publishedAt createdAt targets.provider').lean(),
    CampaignModel.find({ organizationId: orgId, status: { $nin: ['cancelled'] }, $or: [{ scheduledAt: { $gte: from, $lte: to } }, { launchedAt: { $gte: from, $lte: to } }] }).select('name channel status scheduledAt launchedAt').lean(),
  ]);
  return [
    ...posts.map((p) => ({ kind: 'social' as const, id: String(p._id), title: p.text.slice(0, 80) || '(image post)', status: p.status, date: p.publishedAt ?? p.scheduledAt ?? p.createdAt, platforms: [...new Set(p.targets.map((t) => t.provider))] })),
    ...campaigns.map((c) => ({ kind: 'campaign' as const, id: String(c._id), title: c.name, status: c.status, date: c.launchedAt ?? c.scheduledAt, platforms: [c.channel] })),
  ].sort((a, b) => new Date(a.date!).getTime() - new Date(b.date!).getTime());
};

/** Periodic: refresh engagement metrics for posts published in the last 30 days. */
export const syncMetrics = async () => {
  const posts = await SocialPostModel.find({ status: { $in: ['published', 'partially_published'] }, publishedAt: { $gte: new Date(Date.now() - 30 * 86_400_000) } }).limit(500);
  let updated = 0;
  for (const post of posts) {
    for (const t of post.targets.filter((x) => x.status === 'published' && x.externalId)) {
      try {
        const integ = await getIntegration(String(post.organizationId), t.provider as SocialProvider, t.accountKey);
        const m = await SOCIAL_CLIENTS[t.provider as SocialProvider].metrics(integ.credentials as never, integ.config as never, t.externalId!, { orgId: String(post.organizationId), accountKey: t.accountKey });
        if (Object.keys(m).length) { t.metrics = { ...m, updatedAt: new Date() }; updated++; }
      } catch (err) { logger.debug({ err, postId: String(post._id) }, 'Metrics sync skipped'); }
    }
    await post.save();
  }
  return { posts: posts.length, updated };
};

export const socialAnalytics = async (orgId: string, days = 30) => {
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await SocialPostModel.aggregate<{ _id: string; posts: number; likes: number; comments: number; shares: number; failed: number }>([
    { $match: { organizationId: new Types.ObjectId(orgId), createdAt: { $gte: since } } },
    { $unwind: '$targets' },
    { $group: { _id: '$targets.provider', posts: { $sum: { $cond: [{ $eq: ['$targets.status', 'published'] }, 1, 0] } }, failed: { $sum: { $cond: [{ $eq: ['$targets.status', 'failed'] }, 1, 0] } }, likes: { $sum: { $ifNull: ['$targets.metrics.likes', 0] } }, comments: { $sum: { $ifNull: ['$targets.metrics.comments', 0] } }, shares: { $sum: { $ifNull: ['$targets.metrics.shares', 0] } } } },
  ]);
  return { days, byPlatform: rows, note: 'Engagement comes from each platform\'s official API: Facebook reactions, comments and shares; Instagram likes and comments; LinkedIn likes, comments, shares and impressions; TikTok likes, comments, shares and views.' };
};

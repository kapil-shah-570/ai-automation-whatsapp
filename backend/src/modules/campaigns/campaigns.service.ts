import { Types } from 'mongoose';
import { CampaignModel, type CampaignStatus } from './campaign.model';
import { CustomerModel } from '../customers/customer.model';
import { buildCustomerFilter } from '../customers/customer-filter';
import { resolveSegmentRules } from '../customers/customers.service';
import type { RuleSet } from '../customer-segments/segment-rules';
import { MessageModel } from '../conversations/message.model';
import { OrganizationModel } from '../organizations/organization.model';
import { EmailTemplateModel } from '../email/email-template.model';
import { queueEmail } from '../email/email.service';
import { checkCampaignTemplate, queueWhatsAppMessage } from '../whatsapp/whatsapp.service';
import { approvalRequired, cancelApprovalsFor, registerApprovalHandler, requestApproval } from '../approvals/approvals.service';
import { enqueue, getQueue, QUEUES } from '../../queue/queues';
import { BadRequest, Conflict, NotFound } from '../../common/errors';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';
import { bus } from '../../events/bus';
import { publishRealtime } from '../../events/realtime';
import { notify } from '../notifications/notifications.service';
import { logger } from '../../common/logger';
import { cacheGetOrSet } from '../../database/redis';
import { getIntegration } from '../integrations/integrations.service';
import { waClient, type WaConfig, type WaCredentials } from '../whatsapp/whatsapp.client';

const EDITABLE: CampaignStatus[] = ['draft', 'changes_requested', 'rejected'];

export const audienceFilter = async (orgId: string, audience: { type: string; segmentId?: unknown; rules?: unknown; customerIds?: unknown[] }) => {
  if (audience.type === 'customers') {
    const ids = (audience.customerIds ?? []).map((i) => new Types.ObjectId(String(i)));
    return { ...buildCustomerFilter(orgId, {}), _id: { $in: ids } };
  }
  // "All contacts": everyone in the org; reachability and consent are still enforced per message.
  if (audience.type === 'all') return buildCustomerFilter(orgId, {});
  const rules = audience.type === 'segment' ? await resolveSegmentRules(orgId, String(audience.segmentId)) : (audience.rules as RuleSet);
  return buildCustomerFilter(orgId, {}, rules);
};

/** Reachable = has the channel address and is not opted out. Final eligibility is re-checked per message at send. */
const reachableFilter = (channel: 'whatsapp' | 'email') => ({
  ...(channel === 'email' ? { email: { $nin: [null, ''] } } : { phone: { $nin: [null, ''] } }),
  [`consent.${channel}.status`]: { $ne: 'opted_out' },
});

export const estimateAudience = async (orgId: string, channel: 'whatsapp' | 'email', audience: Parameters<typeof audienceFilter>[1]) => {
  const base = await audienceFilter(orgId, audience);
  const addr = reachableFilter(channel);
  const [total, reachable, optedIn] = await Promise.all([
    CustomerModel.countDocuments(base),
    CustomerModel.countDocuments({ ...base, ...addr }),
    CustomerModel.countDocuments({ ...base, ...addr, [`consent.${channel}.status`]: 'opted_in' }),
  ]);
  return { total, reachable, optedIn };
};

export const listCampaigns = async (orgId: string, q: { page: number; limit: number; status?: string; channel?: string; search?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.status) filter.status = q.status;
  if (q.channel) filter.channel = q.channel;
  if (q.search) filter.name = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([CampaignModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('createdBy', 'fullName email').lean(), CampaignModel.countDocuments(filter)]);
  return { items, meta: pageMeta(q, total) };
};

export const getCampaign = async (orgId: string, id: string) => {
  const c = await CampaignModel.findOne({ _id: id, organizationId: orgId }).populate('createdBy approvedBy', 'fullName email').lean();
  if (!c) throw NotFound('Campaign');
  return c;
};

const validateContent = async (orgId: string, channel: string, content: { whatsapp?: unknown; email?: { subject?: string; html?: string; templateId?: string } }) => {
  if (channel === 'whatsapp' && !content.whatsapp) throw BadRequest('WhatsApp content is required');
  if (channel === 'email') {
    const e = content.email;
    if (!e) throw BadRequest('Email content is required');
    if (e.templateId) {
      const t = await EmailTemplateModel.findOne({ _id: e.templateId, organizationId: orgId }).lean();
      if (!t) throw NotFound('Email template');
      e.subject ||= t.subject;
      e.html ||= t.html;
    }
    if (!e.subject || !e.html) throw BadRequest('Email subject and body are required');
  }
};

export const createCampaign = async (orgId: string, actorId: string, input: Record<string, unknown> & { channel: 'whatsapp' | 'email'; content: never; audience: never }) => {
  await validateContent(orgId, input.channel, input.content);
  const est = await estimateAudience(orgId, input.channel, input.audience);
  const c = await new CampaignModel({ ...input, organizationId: orgId, createdBy: actorId, status: 'draft', audienceSize: est.reachable }).save();
  return c.toObject();
};

export const updateCampaign = async (orgId: string, id: string, input: Record<string, unknown>) => {
  const c = await CampaignModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Campaign');
  if (!EDITABLE.includes(c.status as CampaignStatus)) throw Conflict(`Campaign cannot be edited while ${c.status}`);
  c.set(input);
  await validateContent(orgId, c.channel, c.content as never);
  const est = await estimateAudience(orgId, c.channel as 'whatsapp' | 'email', c.audience as never);
  c.set({ audienceSize: est.reachable, status: 'draft' });
  await c.save();
  return c.toObject();
};

export const deleteCampaign = async (orgId: string, id: string) => {
  const c = await CampaignModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Campaign');
  if (!['draft', 'rejected', 'changes_requested', 'cancelled'].includes(c.status)) throw Conflict('Only draft, rejected or cancelled campaigns can be deleted');
  await cancelApprovalsFor('campaign', id);
  await c.deleteOne();
};

/** Moves an approved campaign to scheduled and enqueues the dispatch job (immediately or at scheduledAt). */
const schedule = async (c: InstanceType<typeof CampaignModel>) => {
  const delay = c.scheduledAt ? Math.max(0, c.scheduledAt.getTime() - Date.now()) : 0;
  c.set({ status: 'scheduled' });
  await c.save();
  await enqueue(QUEUES.campaigns, 'dispatch', { organizationId: String(c.organizationId), campaignId: String(c._id) }, { idempotencyKey: `camp-dispatch-${c._id}-${c.updatedAt?.getTime()}`, delay });
  bus.emit('campaign.scheduled', { organizationId: String(c.organizationId), campaignId: String(c._id) });
};

/** Submit for launch: requests approval when org policy requires it, otherwise schedules directly. */
export const launchCampaign = async (orgId: string, id: string, actorId: string, opts: { scheduledAt?: Date } = {}) => {
  const c = await CampaignModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Campaign');
  if (!EDITABLE.includes(c.status as CampaignStatus)) throw Conflict(`Campaign is already ${c.status}`);
  if (opts.scheduledAt) {
    if (opts.scheduledAt.getTime() < Date.now() - 60_000) throw BadRequest('Scheduled time is in the past');
    c.scheduledAt = opts.scheduledAt;
  }
  const est = await estimateAudience(orgId, c.channel as 'whatsapp' | 'email', c.audience as never);
  if (est.reachable === 0) throw BadRequest('No reachable customers in this audience');
  if (c.purpose === 'marketing' && est.optedIn === 0) throw BadRequest('Nobody in this audience has agreed to receive promotions. Mark contacts as opted in, or send a Service update instead.');
  const waContent = c.content?.whatsapp as { type?: string } | undefined;
  if (c.channel === 'whatsapp' && waContent?.type === 'template') await checkCampaignTemplate(orgId, waContent as never, c.purpose as 'marketing' | 'service');
  c.audienceSize = c.purpose === 'marketing' ? est.optedIn : est.reachable;
  const needs = await approvalRequired(orgId, c.channel === 'email' ? 'bulkEmail' : 'bulkWhatsapp');
  if (needs) {
    const a = await requestApproval({
      organizationId: orgId, type: 'campaign', resourceId: id, requestedBy: actorId,
      title: `${c.channel === 'email' ? 'Email' : 'WhatsApp'} campaign "${c.name}"`,
      summary: `${est.reachable} reachable recipients${c.scheduledAt ? `, scheduled ${c.scheduledAt.toISOString()}` : ', send on approval'}`,
      snapshot: { channel: c.channel, content: c.content, audience: c.audience, estimate: est, scheduledAt: c.scheduledAt },
    });
    c.set({ status: 'pending_approval', approvalId: a._id });
    await c.save();
    return { campaign: c.toObject(), approvalRequired: true };
  }
  c.approvedBy = new Types.ObjectId(actorId);
  await schedule(c);
  return { campaign: c.toObject(), approvalRequired: false };
};

registerApprovalHandler('campaign', async ({ organizationId, resourceId, status, decidedBy }) => {
  const c = await CampaignModel.findOne({ _id: resourceId, organizationId });
  if (!c || c.status !== 'pending_approval') return;
  if (status === 'approved') {
    c.approvedBy = new Types.ObjectId(decidedBy);
    await schedule(c);
  } else {
    c.set({ status: status === 'rejected' ? 'rejected' : 'changes_requested' });
    await c.save();
  }
});

/** After timezone/quiet-hours changes: re-check campaigns waiting on quiet hours (dispatch re-defers if still quiet). */
export const recheckDeferredCampaigns = async (orgId: string) => {
  const waiting = await CampaignModel.find({ organizationId: orgId, status: 'scheduled', deferredUntil: { $ne: null } }).select('_id').lean();
  await Promise.all(waiting.map((c) => enqueue(QUEUES.campaigns, 'dispatch', { organizationId: orgId, campaignId: String(c._id) }, { idempotencyKey: `camp-dispatch-${c._id}-recheck-${Date.now()}` })));
  return waiting.length;
};

export const setCampaignState = async (orgId: string, id: string, action: 'pause' | 'resume' | 'cancel' | 'send-now') => {
  const c = await CampaignModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Campaign');
  const allowed: Record<string, string[]> = { pause: ['scheduled', 'running'], resume: ['paused'], 'send-now': ['scheduled'], cancel: ['pending_approval', 'scheduled', 'running', 'paused'] };
  if (!allowed[action]!.includes(c.status)) throw Conflict(`Cannot ${action} a ${c.status} campaign`);
  if (action === 'send-now') {
    // Only for a campaign waiting on quiet hours: the user chose to send anyway.
    if (!c.deferredUntil) throw Conflict('This campaign is not waiting for quiet hours');
    c.set({ respectQuietHours: false, deferredUntil: undefined });
    await c.save();
    await enqueue(QUEUES.campaigns, 'dispatch', { organizationId: orgId, campaignId: id }, { idempotencyKey: `camp-dispatch-${id}-now-${Date.now()}` });
    return c.toObject();
  }
  if (action === 'pause') c.status = 'paused';
  if (action === 'cancel') {
    c.status = 'cancelled';
    await cancelApprovalsFor('campaign', id);
    // Cancel messages that have not gone out yet.
    const pending = await MessageModel.find({ campaignId: c._id, status: 'queued' }).select('_id channel').lean();
    await MessageModel.updateMany({ campaignId: c._id, status: 'queued' }, { status: 'cancelled', $push: { statusHistory: { status: 'cancelled', at: new Date() } } });
    await Promise.all(pending.map(async (m) => {
      const q = getQueue(m.channel === 'email' ? QUEUES.email : QUEUES.whatsapp);
      const job = await q.getJob(`${m.channel === 'email' ? 'email' : 'wa'}-${m._id}`);
      await job?.remove().catch(() => undefined);
    }));
  }
  if (action === 'resume') {
    c.status = 'scheduled';
    c.set({ autoPaused: undefined, lastError: undefined });
    await c.save();
    await enqueue(QUEUES.campaigns, 'dispatch', { organizationId: orgId, campaignId: id }, { idempotencyKey: `camp-dispatch-${id}-resume-${Date.now()}` });
    await enqueue(QUEUES.campaigns, 'release-held', { organizationId: orgId, campaignId: id }, { idempotencyKey: `camp-release-${id}-${Date.now()}`, delay: 2000 });
    return c.toObject();
  }
  await c.save();
  return c.toObject();
};

/** Hours (0-23) in org timezone; quiet window may wrap past midnight. Returns ms until quiet period ends, or 0. */
export const quietHoursDelay = (now: Date, timezone: string, start?: number | null, end?: number | null) => {
  if (start == null || end == null || start === end) return 0;
  const fmt = (tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(now);
  let parts: Intl.DateTimeFormatPart[];
  try { parts = fmt(timezone); } catch { parts = fmt('UTC'); } // tolerate an invalid stored timezone
  const h = Number(parts.find((p) => p.type === 'hour')!.value);
  const m = Number(parts.find((p) => p.type === 'minute')!.value);
  const inQuiet = start < end ? h >= start && h < end : h >= start || h < end;
  if (!inQuiet) return 0;
  const minutesNow = h * 60 + m;
  let minutesUntil = end * 60 - minutesNow;
  if (minutesUntil <= 0) minutesUntil += 24 * 60;
  return minutesUntil * 60_000;
};

const BATCH = 200;
/** Dispatch job: fans out one idempotent message per eligible customer, spread by throttle. Safe to re-run. */
export const dispatchCampaign = async (data: { organizationId: string; campaignId: string }) => {
  const c = await CampaignModel.findOne({ _id: data.campaignId, organizationId: data.organizationId });
  if (!c || !['scheduled', 'running'].includes(c.status)) return { skipped: c?.status ?? 'missing' };
  const org = await OrganizationModel.findById(data.organizationId).select('settings').lean();
  if (c.respectQuietHours) {
    const s = org?.settings as { timezone?: string; messaging?: { quietHoursStart?: number; quietHoursEnd?: number } } | undefined;
    const wait = quietHoursDelay(new Date(), s?.timezone || 'UTC', s?.messaging?.quietHoursStart, s?.messaging?.quietHoursEnd);
    if (wait > 0) {
      await enqueue(QUEUES.campaigns, 'dispatch', data, { idempotencyKey: `camp-dispatch-${c._id}-quiet-${Math.floor(Date.now() / 60_000)}`, delay: wait });
      c.set({ deferredUntil: new Date(Date.now() + wait) });
      await c.save();
      await publishRealtime(data.organizationId, 'campaign.status', { id: data.campaignId, status: c.status });
      return { deferredMs: wait };
    }
  }
  c.set({ status: 'running', launchedAt: c.launchedAt ?? new Date(), deferredUntil: undefined });
  await c.save();
  await publishRealtime(data.organizationId, 'campaign.status', { id: data.campaignId, status: 'running' });

  const filter = { ...(await audienceFilter(data.organizationId, c.audience as never)), ...reachableFilter(c.channel as 'whatsapp' | 'email') };
  const spacing = Math.ceil(60_000 / (c.throttlePerMinute ?? 60));
  let index = 0;
  let lastId: Types.ObjectId | undefined;
  const email = c.content?.email;
  for (;;) {
    const fresh = await CampaignModel.findById(c._id).select('status').lean();
    if (fresh?.status !== 'running') return { stopped: fresh?.status, processed: index };
    const batch = await CustomerModel.find(lastId ? { ...filter, _id: { $gt: lastId } } : filter).sort({ _id: 1 }).limit(BATCH).select('_id').lean();
    if (!batch.length) break;
    for (const cust of batch) {
      const customerId = String(cust._id);
      const common = { organizationId: data.organizationId, customerId, source: 'campaign' as const, purpose: c.purpose as 'marketing' | 'service', campaignId: String(c._id), idempotencyKey: `camp-${c._id}-${customerId}-${c.channel}`, delayMs: index * spacing };
      try {
        if (c.channel === 'whatsapp') await queueWhatsAppMessage({ ...common, message: c.content!.whatsapp as never, personalize: true });
        else await queueEmail({ ...common, subject: email!.subject!, html: email!.html!, text: email!.text ?? undefined, provider: email!.provider ?? undefined, accountKey: email!.accountKey ?? undefined });
      } catch (err) {
        // Configuration errors (no integration, unapproved template) abort the campaign; per-customer issues are recorded as blocked messages.
        const e = err as { statusCode?: number; message: string };
        if (e.statusCode && [400, 422, 424].includes(e.statusCode) && index === 0) {
          c.set({ status: 'failed', lastError: e.message });
          await c.save();
          await notify({ organizationId: data.organizationId, category: 'campaigns', title: `Campaign "${c.name}" failed`, body: e.message, link: `/campaigns/${c._id}`, severity: 'error', permission: 'campaigns:write' });
          return { failed: e.message };
        }
        logger.warn({ err, campaignId: String(c._id), customerId }, 'Campaign message skipped');
      }
      index++;
    }
    lastId = batch[batch.length - 1]!._id as Types.ObjectId;
  }
  await refreshCampaignStats(String(c._id));
  return { processed: index };
};

/**
 * After a pause: re-queues messages whose send job already ran while the campaign was paused (they were held, still "queued").
 * Messages whose delayed job has not fired yet keep it. Throttle spacing is preserved.
 */
export const releaseHeldMessages = async (data: { organizationId: string; campaignId: string }) => {
  const c = await CampaignModel.findOne({ _id: data.campaignId, organizationId: data.organizationId }).select('status throttlePerMinute channel').lean();
  if (!c || !['scheduled', 'running'].includes(c.status)) return { skipped: c?.status ?? 'missing' };
  const spacing = Math.ceil(60_000 / (c.throttlePerMinute ?? 60));
  const queueName = c.channel === 'email' ? QUEUES.email : QUEUES.whatsapp;
  const prefix = c.channel === 'email' ? 'email' : 'wa';
  const q = getQueue(queueName);
  let released = 0;
  let lastId: Types.ObjectId | undefined;
  for (;;) {
    const batch = await MessageModel.find({ campaignId: c._id, status: 'queued', ...(lastId ? { _id: { $gt: lastId } } : {}) }).sort({ _id: 1 }).limit(500).select('_id').lean();
    if (!batch.length) break;
    for (const m of batch) {
      const job = await q.getJob(`${prefix}-${m._id}`);
      const state = job ? await job.getState() : 'missing';
      if (state === 'delayed' || state === 'waiting' || state === 'active' || state === 'prioritized') continue;
      await enqueue(queueName, 'send', { organizationId: data.organizationId, messageId: String(m._id) }, { idempotencyKey: `${prefix}-${m._id}-r${Date.now()}`, delay: released * spacing });
      released++;
    }
    lastId = batch[batch.length - 1]!._id as Types.ObjectId;
  }
  return { released };
};

/** Reputation limits. Gmail/Yahoo want spam complaints under 0.3%; more than ~5% hard bounces marks a sender as a list-buyer. */
export const HEALTH_LIMITS = { minSample: 100, bounceRate: 0.05, complaintRate: 0.003, minComplaints: 2, whatsappFailRate: 0.3 };

/** Delivery health of a campaign so far, and a reason to stop when it is hurting the sender's reputation. */
export const campaignHealth = async (c: { _id: unknown; organizationId: unknown; channel: string }) => {
  const id = new Types.ObjectId(String(c._id));
  const [attempted, bounced, complained, failed] = await Promise.all([
    MessageModel.countDocuments({ campaignId: id, status: { $in: ['sent', 'delivered', 'read', 'failed'] } }),
    MessageModel.countDocuments({ campaignId: id, 'error.code': 'BOUNCED' }),
    MessageModel.countDocuments({ campaignId: id, 'interactive.complained': true }),
    MessageModel.countDocuments({ campaignId: id, status: 'failed' }),
  ]);
  const rates = { attempted, bounced, complained, failed, bounceRate: attempted ? bounced / attempted : 0, complaintRate: attempted ? complained / attempted : 0, failRate: attempted ? failed / attempted : 0 };
  let stop: string | undefined;
  if (c.channel === 'email' && attempted >= HEALTH_LIMITS.minSample) {
    if (rates.complaintRate > HEALTH_LIMITS.complaintRate && complained >= HEALTH_LIMITS.minComplaints) stop = `${complained} people marked this email as spam (${(rates.complaintRate * 100).toFixed(2)}%, the limit is 0.3%). Sending more would push your emails into spam folders.`;
    else if (rates.bounceRate > HEALTH_LIMITS.bounceRate) stop = `${bounced} addresses bounced (${(rates.bounceRate * 100).toFixed(1)}%, the safe limit is 5%). Clean the contact list before continuing.`;
  }
  if (c.channel === 'whatsapp') {
    const quality = await cacheGetOrSet(`wa-quality:${String(c.organizationId)}`, 600, async () => {
      try {
        const integ = await getIntegration<WaCredentials, WaConfig>(String(c.organizationId), 'whatsapp');
        return (await waClient.getPhoneNumber(integ.credentials, integ.config)).quality_rating ?? null;
      } catch { return null; }
    });
    if (quality === 'RED') stop = 'WhatsApp rates your number\'s quality as LOW (red). Pausing protects the number from being limited or blocked. Check what customers are reporting before sending more.';
    else if (attempted >= HEALTH_LIMITS.minSample && rates.failRate > HEALTH_LIMITS.whatsappFailRate) stop = `${failed} of ${attempted} WhatsApp messages failed (${Math.round(rates.failRate * 100)}%). Check the failure reasons before continuing.`;
  }
  return { ...rates, stop };
};

/** Pauses a running campaign automatically and tells the team why. */
const autoPause = async (c: { _id: unknown; organizationId: unknown; name: string }, reason: string) => {
  const r = await CampaignModel.updateOne({ _id: c._id, status: { $in: ['running', 'scheduled'] } }, { status: 'paused', autoPaused: { reason, at: new Date() }, lastError: reason });
  if (!r.modifiedCount) return false;
  logger.warn({ campaignId: String(c._id), reason }, 'Campaign auto-paused');
  await publishRealtime(String(c.organizationId), 'campaign.status', { id: String(c._id), status: 'paused' });
  await notify({ organizationId: String(c.organizationId), category: 'campaigns', title: `Campaign "${c.name}" was paused automatically`, body: reason, link: `/campaigns/${c._id}`, severity: 'error', permission: 'campaigns:write', dedupeKey: `camp-autopause-${c._id}-${Date.now()}` });
  return true;
};

export const campaignStats = async (campaignId: string) => {
  const rows = await MessageModel.aggregate<{ _id: string; n: number }>([{ $match: { campaignId: new Types.ObjectId(campaignId) } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  const by = Object.fromEntries(rows.map((r) => [r._id, r.n])) as Record<string, number>;
  const g = (k: string) => by[k] ?? 0;
  // delivered includes read; sent includes delivered.
  const read = g('read');
  const delivered = g('delivered') + read;
  const sent = g('sent') + delivered;
  return { targeted: rows.reduce((s, r) => s + r.n, 0), queued: g('queued'), blocked: g('blocked'), cancelled: g('cancelled'), sent, delivered, read, failed: g('failed') };
};

export const refreshCampaignStats = async (campaignId: string) => {
  const stats = await campaignStats(campaignId);
  await CampaignModel.updateOne({ _id: campaignId }, { stats: { ...stats, updatedAt: new Date() } });
  return stats;
};

/** Periodic: refresh stats of running campaigns and complete those with nothing left to send. */
export const finalizeRunningCampaigns = async () => {
  const running = await CampaignModel.find({ status: 'running' }).select('_id organizationId name launchedAt channel').lean();
  for (const c of running) {
    const stats = await refreshCampaignStats(String(c._id));
    if (stats.queued > 0) {
      const health = await campaignHealth(c);
      if (health.stop && (await autoPause(c, health.stop))) continue;
    }
    const dispatchActive = await getQueue(QUEUES.campaigns).getJobs(['active', 'waiting', 'delayed']).then((jobs) => jobs.some((j) => j.data?.campaignId === String(c._id)));
    if (stats.queued === 0 && !dispatchActive) {
      const r = await CampaignModel.updateOne({ _id: c._id, status: 'running' }, { status: 'completed', completedAt: new Date() });
      if (r.modifiedCount) {
        bus.emit('campaign.completed', { organizationId: String(c.organizationId), campaignId: String(c._id) });
        await publishRealtime(String(c.organizationId), 'campaign.status', { id: String(c._id), status: 'completed' });
        await notify({ organizationId: String(c.organizationId), category: 'campaigns', title: `Campaign "${c.name}" completed`, body: `${stats.sent} sent, ${stats.failed} failed, ${stats.blocked} blocked`, link: `/campaigns/${c._id}`, severity: 'success', permission: 'campaigns:write', dedupeKey: `camp-done-${c._id}` });
      }
    }
  }
  return { checked: running.length };
};

export const campaignRecipients = async (orgId: string, id: string, q: { page: number; limit: number; status?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId, campaignId: id };
  if (q.status) filter.status = q.status;
  const [items, total] = await Promise.all([
    MessageModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).select('customerId status error sentAt deliveredAt readAt failedAt createdAt').populate('customerId', 'fullName email phone').lean(),
    MessageModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

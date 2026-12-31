import { composeEmail, composeWhatsApp, type EmailSource } from '../messaging/compose.service';
import { ActivityModel } from '../customers/activity.model';
import { Types } from 'mongoose';
import { CampaignModel, type CampaignStatus } from './campaign.model';
import { CustomerModel } from '../customers/customer.model';
import { buildCustomerFilter, fileCondition } from '../customers/customer-filter';
import { resolveSegmentRules } from '../customers/customers.service';
import type { RuleSet } from '../customer-segments/segment-rules';
import { MessageModel } from '../conversations/message.model';
import { OrganizationModel } from '../organizations/organization.model';
import { EmailTemplateModel } from '../email/templates/email-template.model';
import { BULK_PRIORITY, queueEmail } from '../email/sending/email.service';
import { checkCampaignTemplate, queueWhatsAppMessage, WA_BULK_PRIORITY } from '../whatsapp/whatsapp.service';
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
import { contactsUsed, dailyContactLimit } from '../whatsapp/wa-limits';

const EDITABLE: CampaignStatus[] = ['draft', 'changes_requested', 'rejected'];

/** People a bulk message was already made for on this channel (sent, or waiting to go out). Failed and blocked ones do not count. */
const alreadySentIds = (orgId: string, channel: string) =>
  MessageModel.distinct('customerId', { organizationId: new Types.ObjectId(orgId), channel, direction: 'outbound', source: 'campaign', status: { $in: ['queued', 'pending_approval', 'sent', 'delivered', 'read'] } } as never);

export const audienceFilter = async (orgId: string, audience: { type: string; segmentId?: unknown; rules?: unknown; customerIds?: unknown[]; importIds?: unknown[]; sentBefore?: string | null; skipRisky?: boolean | null }, channel: 'whatsapp' | 'email') => {
  if (audience.type === 'customers') {
    const ids = (audience.customerIds ?? []).map((i) => new Types.ObjectId(String(i)));
    return { ...buildCustomerFilter(orgId, {}), _id: { $in: ids } };
  }
  // Everyone in the chosen Excel files; someone in two of them is one person, so they get one message.
  if (audience.type === 'file') {
    const and: Record<string, unknown>[] = [buildCustomerFilter(orgId, {}), fileCondition((audience.importIds ?? []).map(String))];
    if (audience.sentBefore) and.push({ _id: { [audience.sentBefore === 'yes' ? '$in' : '$nin']: await alreadySentIds(orgId, channel) } });
    return { $and: and };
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

/** Email addresses that are left out: those that do not work, and the risky ones when asked. */
export const skippedChecks = (skipRisky?: boolean | null) => (skipRisky ? ['bad', 'risky'] : ['bad']);

export const estimateAudience = async (orgId: string, channel: 'whatsapp' | 'email', audience: Parameters<typeof audienceFilter>[1]) => {
  const base = await audienceFilter(orgId, audience, channel);
  const everyone = reachableFilter(channel);
  const addr: Record<string, unknown> = channel === 'email' ? { ...everyone, 'emailCheck.status': { $nin: skippedChecks(audience.skipRisky) } } : everyone;
  // WhatsApp only: who messaged in the last 24 hours (instant templates reach only them).
  const inWindow = { lastInboundAt: { $gte: new Date(Date.now() - 24 * 3600_000) } };
  const [total, reachable, optedIn, reachableInWindow, optedInInWindow] = await Promise.all([
    CustomerModel.countDocuments(base),
    CustomerModel.countDocuments({ ...base, ...addr }),
    CustomerModel.countDocuments({ ...base, ...addr, [`consent.${channel}.status`]: 'opted_in' }),
    channel === 'whatsapp' ? CustomerModel.countDocuments({ ...base, ...addr, ...inWindow }) : 0,
    channel === 'whatsapp' ? CustomerModel.countDocuments({ ...base, ...addr, ...inWindow, [`consent.${channel}.status`]: 'opted_in' }) : 0,
  ]);
  if (channel !== 'whatsapp') {
    const [badEmail, riskyEmail] = await Promise.all((['bad', 'risky'] as const).map((status) => CustomerModel.countDocuments({ ...base, ...everyone, 'emailCheck.status': status })));
    return { total, reachable, optedIn, badEmail, riskyEmail };
  }
  // How many new people the number may message per rolling 24 hours (Meta's messaging limit), for the "takes N days" hint.
  const integ = await getIntegration<WaCredentials, WaConfig & { dailyLimit?: unknown }>(orgId, 'whatsapp').catch(() => null);
  const limits = integ ? await dailyContactLimit(orgId, integ.config) : { tier: null, limit: null };
  const dailyLimit = limits.limit === null ? null : { tier: limits.tier, perDay: limits.limit, usedLast24h: await contactsUsed(orgId) };
  return { total, reachable, optedIn, reachableInWindow, optedInInWindow, dailyLimit };
};

/**
 * Records that the selected contacts agreed to promotions on a channel, for a sender who has that consent
 * (collected in the shop, on a form, by phone...). Never touches people who unsubscribed or have no address.
 */
export const markAudienceOptedIn = async (orgId: string, actorId: string, channel: 'whatsapp' | 'email', audience: Parameters<typeof audienceFilter>[1], note?: string) => {
  const filter = { ...(await audienceFilter(orgId, audience, channel)), ...reachableFilter(channel), [`consent.${channel}.status`]: { $nin: ['opted_in', 'opted_out'] } };
  const ids = (await CustomerModel.find(filter).select('_id').limit(50_000).lean()).map((c) => c._id);
  if (!ids.length) return { updated: 0 };
  const now = new Date();
  const text = note?.trim() || 'Marked as agreed to promotions on the Send page';
  const r = await CustomerModel.updateMany({ _id: { $in: ids }, organizationId: orgId }, { [`consent.${channel}`]: { status: 'opted_in', source: 'bulk_confirmation', note: text, updatedAt: now } });
  await ActivityModel.insertMany(ids.map((customerId) => ({ organizationId: orgId, customerId, type: 'consent_changed', title: `${channel} consent: opted in`, body: text, actorId, metadata: { source: 'bulk_confirmation' } })));
  return { updated: r.modifiedCount };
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

const validateContent = async (orgId: string, channel: string, content: { whatsapp?: unknown; email?: { subject?: string; html?: string; text?: string; templateId?: string } & Partial<EmailSource> }, purpose?: string) => {
  if (channel === 'whatsapp' && !content.whatsapp) throw BadRequest('WhatsApp content is required');
  const wa = content.whatsapp as { type?: string; text?: string; format?: string } | undefined;
  if (channel === 'whatsapp' && wa?.type === 'text' && wa.format === 'rich' && wa.text) {
    const { message } = composeWhatsApp(wa.text);
    if (message.type === 'text' && message.text.length > 4096) throw BadRequest('WhatsApp messages can have at most 4,096 characters. Please shorten it.');
  }
  if (channel === 'email') {
    const e = content.email;
    if (!e) throw BadRequest('Email content is required');
    // Written in the editor: the designed HTML and plain text are made here (the formatted text is kept for editing later).
    if (e.source?.trim()) Object.assign(e, await composeEmail(orgId, e as EmailSource, { marketing: purpose !== 'service' }));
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
  await validateContent(orgId, input.channel, input.content, input.purpose as string | undefined);
  const est = await estimateAudience(orgId, input.channel, input.audience);
  const c = await new CampaignModel({ ...input, organizationId: orgId, createdBy: actorId, status: 'draft', audienceSize: est.reachable }).save();
  return c.toObject();
};

export const updateCampaign = async (orgId: string, id: string, input: Record<string, unknown>) => {
  const c = await CampaignModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Campaign');
  if (!EDITABLE.includes(c.status as CampaignStatus)) throw Conflict(`Campaign cannot be edited while ${c.status}`);
  c.set(input);
  await validateContent(orgId, c.channel, c.content as never, c.purpose ?? undefined);
  const est = await estimateAudience(orgId, c.channel as 'whatsapp' | 'email', c.audience as never);
  c.set({ audienceSize: est.reachable, status: 'draft' });
  await c.save();
  return c.toObject();
};

/**
 * Deletes a send in any state. One still going (scheduled, running, paused, waiting for approval) is stopped first,
 * so nothing more goes out. withMessages also removes its messages from contacts' chat history and the reports;
 * otherwise they stay there, no longer linked to the deleted send.
 */
export const deleteCampaign = async (orgId: string, id: string, opts: { withMessages?: boolean } = {}) => {
  const c = await CampaignModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Campaign');
  if (['pending_approval', 'scheduled', 'running', 'paused'].includes(c.status)) {
    c.set({ status: 'cancelled' });
    await c.save(); // the dispatcher checks the status and stops
  }
  await MessageModel.updateMany({ organizationId: orgId, campaignId: c._id, status: 'queued' }, { status: 'cancelled', $push: { statusHistory: { status: 'cancelled', at: new Date() } } });
  await cancelApprovalsFor('campaign', id);
  const messages = opts.withMessages
    ? (await MessageModel.deleteMany({ organizationId: orgId, campaignId: c._id })).deletedCount
    : (await MessageModel.updateMany({ organizationId: orgId, campaignId: c._id }, { $unset: { campaignId: 1 } })).modifiedCount;
  await c.deleteOne();
  return { deleted: true, messagesDeleted: opts.withMessages ? messages : 0 };
};

/** Deletes many sends: the ones picked, or every one matching a channel / purpose / status. */
export const deleteCampaigns = async (orgId: string, q: { ids?: string[]; channel?: string; purpose?: string; status?: string; withMessages?: boolean }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.ids?.length) filter._id = { $in: q.ids };
  if (q.channel) filter.channel = q.channel;
  if (q.purpose) filter.purpose = q.purpose;
  if (q.status) filter.status = q.status;
  const ids = (await CampaignModel.find(filter).select('_id').limit(2000).lean()).map((c) => String(c._id));
  let messagesDeleted = 0;
  for (const id of ids) messagesDeleted += (await deleteCampaign(orgId, id, { withMessages: q.withMessages })).messagesDeleted;
  return { deleted: ids.length, messagesDeleted };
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
  let needsWindow = waContent?.type === 'text';
  if (c.channel === 'whatsapp' && waContent?.type === 'template') needsWindow = (await checkCampaignTemplate(orgId, waContent as never, c.purpose as 'marketing' | 'service')).source === 'instant';
  // Written messages and instant templates reach only people who wrote in the last 24 hours (WhatsApp's rule).
  if (c.channel === 'whatsapp' && needsWindow && (c.purpose === 'marketing' ? est.optedInInWindow : est.reachableInWindow) === 0) {
    throw BadRequest('Nobody here messaged you in the last 24 hours, and WhatsApp only delivers written messages and instant templates to them. Use a template approved by WhatsApp to reach everyone.');
  }
  c.audienceSize = c.channel === 'whatsapp' && needsWindow
    ? (c.purpose === 'marketing' ? est.optedInInWindow : est.reachableInWindow) ?? 0
    : c.purpose === 'marketing' ? est.optedIn : est.reachable;
  c.launchedBy = new Types.ObjectId(actorId);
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
    // Someone read the warning and chose to go on. Counting the old failures again would pause it within a minute, every time.
    if (c.autoPaused?.reason) c.set('healthFrom', await healthCounts(c._id));
    c.set({ autoPaused: undefined, lastError: undefined });
    await c.save();
    // Paused before its planned time: it still goes out at that time, not the moment it is resumed.
    const delay = !c.launchedAt && c.scheduledAt ? Math.max(0, c.scheduledAt.getTime() - Date.now()) : 0;
    await enqueue(QUEUES.campaigns, 'dispatch', { organizationId: orgId, campaignId: id }, { idempotencyKey: `camp-dispatch-${id}-resume-${Date.now()}`, delay });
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
/** Recipients handled per dispatch job; the rest continue in a follow-up job so one job never runs into its timeout. */
export const DISPATCH_CHUNK = 1000;
export interface DispatchCursor { lastId: string; index: number; startedAt: number }
/**
 * Dispatch job: fans out one idempotent message per eligible customer, spread by throttle. Safe to re-run.
 * Large audiences are processed in chunks: each job handles DISPATCH_CHUNK recipients, then enqueues a continuation
 * carrying the cursor, so throttle spacing stays continuous across chunks.
 */
export const dispatchCampaign = async (data: { organizationId: string; campaignId: string; cursor?: DispatchCursor }) => {
  const c = await CampaignModel.findOne({ _id: data.campaignId, organizationId: data.organizationId });
  if (!c || !['scheduled', 'running'].includes(c.status)) return { skipped: c?.status ?? 'missing' };
  if (data.cursor && c.status !== 'running') return { skipped: c.status };
  if (!data.cursor) {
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
  }

  const filter = { ...(await audienceFilter(data.organizationId, c.audience as never, c.channel as 'whatsapp' | 'email')), ...reachableFilter(c.channel as 'whatsapp' | 'email') };
  const spacing = Math.ceil(60_000 / (c.throttlePerMinute ?? 60));
  let index = data.cursor?.index ?? 0;
  let lastId: Types.ObjectId | undefined = data.cursor ? new Types.ObjectId(data.cursor.lastId) : undefined;
  const startedAt = data.cursor?.startedAt ?? Date.now();
  const chunkEnd = index + DISPATCH_CHUNK;
  const email = c.content?.email;
  for (;;) {
    const fresh = await CampaignModel.findById(c._id).select('status').lean();
    if (fresh?.status !== 'running') return { stopped: fresh?.status, processed: index };
    if (index >= chunkEnd && lastId) {
      const cursor: DispatchCursor = { lastId: String(lastId), index, startedAt };
      await enqueue(QUEUES.campaigns, 'dispatch', { organizationId: data.organizationId, campaignId: data.campaignId, cursor }, { idempotencyKey: `camp-dispatch-${c._id}-${startedAt}-c${index}` });
      return { processed: index, continued: true };
    }
    // $and, not a spread: the filter can already limit _id (picked people), and overwriting that would send to everyone else.
    const batch = await CustomerModel.find(lastId ? { $and: [filter, { _id: { $gt: lastId } }] } : filter).sort({ _id: 1 }).limit(Math.min(BATCH, chunkEnd - index)).select('_id').lean();
    if (!batch.length) break;
    for (const cust of batch) {
      const customerId = String(cust._id);
      const common = { organizationId: data.organizationId, customerId, source: 'campaign' as const, purpose: c.purpose as 'marketing' | 'service', campaignId: String(c._id), idempotencyKey: `camp-${c._id}-${customerId}-${c.channel}`, delayMs: Math.max(0, startedAt + index * spacing - Date.now()) };
      try {
        if (c.channel === 'whatsapp') await queueWhatsAppMessage({ ...common, message: c.content!.whatsapp as never, personalize: true });
        else await queueEmail({ ...common, subject: email!.subject!, html: email!.html!, text: email!.text ?? undefined, provider: email!.provider ?? undefined, accountKey: email!.accountKey ?? undefined, skipRisky: c.audience?.skipRisky ?? undefined });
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
      await enqueue(queueName, 'send', { organizationId: data.organizationId, messageId: String(m._id) }, { idempotencyKey: `${prefix}-${m._id}-r${Date.now()}`, delay: released * spacing, priority: c.channel === 'email' ? BULK_PRIORITY : WA_BULK_PRIORITY });
      released++;
    }
    lastId = batch[batch.length - 1]!._id as Types.ObjectId;
  }
  return { released };
};

/** Reputation limits. Gmail/Yahoo want spam complaints under 0.3%; more than ~5% hard bounces marks a sender as a list-buyer. */
export const HEALTH_LIMITS = { minSample: 100, bounceRate: 0.05, complaintRate: 0.003, minComplaints: 2, whatsappFailRate: 0.3 };

const healthCounts = async (campaignId: unknown) => {
  const id = new Types.ObjectId(String(campaignId));
  const [attempted, bounced, complained, failed] = await Promise.all([
    MessageModel.countDocuments({ campaignId: id, status: { $in: ['sent', 'delivered', 'read', 'failed'] } }),
    MessageModel.countDocuments({ campaignId: id, 'error.code': { $in: ['BOUNCED', 'RETURNED'] } }),
    MessageModel.countDocuments({ campaignId: id, 'interactive.complained': true }),
    MessageModel.countDocuments({ campaignId: id, status: 'failed' }),
  ]);
  return { attempted, bounced, complained, failed };
};

/** Delivery health of a campaign so far (or since it was resumed after an automatic pause), and a reason to stop when it is hurting the sender's reputation. */
export const campaignHealth = async (c: { _id: unknown; organizationId: unknown; channel: string; healthFrom?: Partial<Record<'attempted' | 'bounced' | 'complained' | 'failed', number | null>> | null }) => {
  const all = await healthCounts(c._id);
  const since = (k: keyof typeof all) => Math.max(0, all[k] - (c.healthFrom?.[k] ?? 0));
  const [attempted, bounced, complained, failed] = [since('attempted'), since('bounced'), since('complained'), since('failed')];
  const rates = { attempted, bounced, complained, failed, bounceRate: attempted ? bounced / attempted : 0, complaintRate: attempted ? complained / attempted : 0, failRate: attempted ? failed / attempted : 0 };
  let stop: string | undefined;
  if (c.channel === 'email' && attempted >= HEALTH_LIMITS.minSample) {
    if (rates.complaintRate > HEALTH_LIMITS.complaintRate && complained >= HEALTH_LIMITS.minComplaints) stop = `${complained} people marked this email as spam (${(rates.complaintRate * 100).toFixed(2)}%, the limit is 0.3%). Sending more would push your emails into spam folders.`;
    else if (rates.bounceRate > HEALTH_LIMITS.bounceRate) stop = `${bounced} emails came back undelivered (${(rates.bounceRate * 100).toFixed(1)}%, the safe limit is 5%). Clean the contact list before continuing.`;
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
  const rows = await MessageModel.aggregate<{ _id: { status: string; code?: string }; n: number }>([{ $match: { campaignId: new Types.ObjectId(campaignId) } }, { $group: { _id: { status: '$status', code: '$error.code' }, n: { $sum: 1 } } }]);
  const g = (status: string, codes?: string[]) => rows.reduce((t, r) => t + (r._id.status === status && (!codes || codes.includes(r._id.code ?? '')) ? r.n : 0), 0);
  // delivered includes read; sent includes delivered.
  const read = g('read');
  const delivered = g('delivered') + read;
  const sent = g('sent') + delivered;
  return {
    targeted: rows.reduce((s, r) => s + r.n, 0), queued: g('queued'), blocked: g('blocked'), cancelled: g('cancelled'), sent, delivered, read, failed: g('failed'),
    /** Emails that came back (part of failed), and people left out because their address does not work or is risky (part of blocked). */
    returned: g('failed', ['BOUNCED', 'RETURNED']), badEmail: g('blocked', ['BAD_EMAIL', 'RISKY_EMAIL', 'SUPPRESSED']),
  };
};

export const refreshCampaignStats = async (campaignId: string) => {
  const stats = await campaignStats(campaignId);
  await CampaignModel.updateOne({ _id: campaignId }, { stats: { ...stats, updatedAt: new Date() } });
  return stats;
};

/** Periodic: refresh stats of running campaigns and complete those with nothing left to send. */
export const finalizeRunningCampaigns = async () => {
  const running = await CampaignModel.find({ status: 'running' }).select('_id organizationId name launchedAt channel healthFrom').lean();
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

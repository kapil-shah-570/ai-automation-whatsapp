import { Types } from 'mongoose';
import { ConversationModel } from './conversation.model';
import { MessageModel } from './message.model';
import { CustomerModel } from '../customers/customer.model';
import { NotFound } from '../../common/errors';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';
import { publishRealtime } from '../../events/realtime';
import { bus } from '../../events/bus';
import { releaseOnce } from '../../database/redis';

/** Redis claim that limits the "connecting you with our team" reply to one per hand-off. */
export const handoffClaimKey = (conversationId: string) => `ai-holding:${conversationId}`;

export const getOrCreateConversation = async (orgId: string, customerId: string, channel: 'whatsapp' | 'email') => {
  const c = await ConversationModel.findOneAndUpdate(
    { organizationId: orgId, customerId, channel },
    { $setOnInsert: { organizationId: orgId, customerId, channel, status: 'open', mode: 'ai' } },
    { upsert: true, returnDocument: 'after' },
  );
  return c!;
};

export const touchConversation = async (conversationId: string, m: { direction: 'inbound' | 'outbound'; preview: string; at?: Date }) => {
  const at = m.at ?? new Date();
  const update: Record<string, unknown> = { $set: { lastMessageAt: at, lastMessagePreview: m.preview.slice(0, 200), lastDirection: m.direction } };
  if (m.direction === 'inbound') {
    (update.$set as Record<string, unknown>).lastInboundAt = at;
    (update.$set as Record<string, unknown>).status = 'open';
    update.$inc = { unreadCount: 1 };
  }
  const c = await ConversationModel.findByIdAndUpdate(conversationId, update, { returnDocument: 'after' }).lean();
  if (c) await publishRealtime(String(c.organizationId), 'conversation.updated', { conversationId, direction: m.direction });
  return c;
};

export const listConversations = async (orgId: string, q: { page: number; limit: number; status?: string; channel?: string; assignedTo?: string; mode?: string; unread?: boolean; escalated?: boolean; search?: string }) => {
  const filter: Record<string, unknown> = { organizationId: new Types.ObjectId(orgId) };
  if (q.status) filter.status = q.status;
  if (q.channel) filter.channel = q.channel;
  if (q.assignedTo) filter.assignedTo = new Types.ObjectId(q.assignedTo);
  if (q.mode) filter.mode = q.mode;
  if (q.unread) filter.unreadCount = { $gt: 0 };
  if (q.escalated) filter['escalated.at'] = { $ne: null };
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    const ids = await CustomerModel.find({ organizationId: orgId, $or: [{ fullName: rx }, { phone: rx }, { email: rx }] }).select('_id').limit(500).lean();
    filter.customerId = { $in: ids.map((i) => i._id) };
  }
  const [items, total] = await Promise.all([
    ConversationModel.find(filter).sort({ lastMessageAt: -1 }).skip(toSkip(q)).limit(q.limit)
      .populate('customerId', 'fullName phone email consent tags').populate('assignedTo', 'fullName').lean(),
    ConversationModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

export const getConversation = async (orgId: string, id: string) => {
  const c = await ConversationModel.findOne({ _id: id, organizationId: orgId }).populate('customerId').populate('assignedTo', 'fullName').lean({ flattenMaps: true });
  if (!c) throw NotFound('Conversation');
  return c;
};

/**
 * A page of a conversation's messages, oldest first. With `before` (a message id) it returns the messages
 * just older than that one, so the inbox can scroll back through the whole history (10,000+ messages)
 * without skip/count cost. Without it, the newest page; `page` still works for older clients.
 */
export const listMessages = async (orgId: string, conversationId: string, q: { page: number; limit: number; before?: string; after?: string }) => {
  if (!(await ConversationModel.exists({ _id: conversationId, organizationId: orgId }))) throw NotFound('Conversation');
  const filter: Record<string, unknown> = { organizationId: new Types.ObjectId(orgId), conversationId: new Types.ObjectId(conversationId) };
  const sort = { createdAt: -1, _id: -1 } as const;
  if (q.before || q.after) {
    const ref = await MessageModel.findOne({ _id: q.before ?? q.after, ...filter }).select('createdAt').lean();
    if (!ref) throw NotFound('Message');
    const at = ref.createdAt as Date;
    if (q.before) filter.$or = [{ createdAt: { $lt: at } }, { createdAt: at, _id: { $lt: ref._id } }];
    else filter.$or = [{ createdAt: { $gt: at } }, { createdAt: at, _id: { $gt: ref._id } }];
    if (q.after) {
      // Newer than a message the inbox already shows: oldest first, so a long gap fills in order.
      const items = await MessageModel.find(filter).sort({ createdAt: 1, _id: 1 }).limit(q.limit + 1).populate('sentBy', 'fullName').lean();
      const hasMore = items.length > q.limit;
      return { items: items.slice(0, q.limit), meta: { limit: q.limit, hasMore } };
    }
    const items = await MessageModel.find(filter).sort(sort).limit(q.limit + 1).populate('sentBy', 'fullName').lean();
    const hasMore = items.length > q.limit;
    return { items: items.slice(0, q.limit).reverse(), meta: { limit: q.limit, hasMore } };
  }
  const [items, total] = await Promise.all([
    MessageModel.find(filter).sort(sort).skip(toSkip(q)).limit(q.limit).populate('sentBy', 'fullName').lean(),
    MessageModel.countDocuments(filter),
  ]);
  return { items: items.reverse(), meta: { ...pageMeta(q, total), hasMore: toSkip(q) + items.length < total } };
};

export const updateConversation = async (orgId: string, id: string, patch: { status?: string; mode?: string; assignedTo?: string | null }) => {
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  if (patch.status) set.status = patch.status;
  if (patch.mode) { set.mode = patch.mode; if (patch.mode === 'ai') unset.escalated = 1; }
  if (patch.status === 'closed') unset.escalated = 1; // resolved: nothing is waiting for a person any more
  if (patch.assignedTo === null) unset.assignedTo = 1;
  else if (patch.assignedTo) set.assignedTo = patch.assignedTo;
  const c = await ConversationModel.findOneAndUpdate({ _id: id, organizationId: orgId }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { returnDocument: 'after' }).lean();
  if (!c) throw NotFound('Conversation');
  if (unset.escalated) await releaseOnce(handoffClaimKey(id)); // a later hand-off may tell the customer again
  await publishRealtime(orgId, 'conversation.updated', { conversationId: id, ...(unset.escalated ? { escalationCleared: true } : {}) });
  return c;
};

export const markConversationRead = async (orgId: string, id: string) => {
  await ConversationModel.updateOne({ _id: id, organizationId: orgId }, { unreadCount: 0 });
};

/**
 * Hands a conversation to the team: AI replies pause (mode human), the conversation is marked
 * "Human assistance required", the customer message that triggered it is flagged, and every agent
 * online gets an alarm until someone acknowledges it.
 */
export const escalateConversation = async (orgId: string, id: string, reason: string, opts: { messageId?: string } = {}) => {
  const at = new Date();
  const c = await ConversationModel.findOneAndUpdate(
    { _id: id, organizationId: orgId },
    { $set: { mode: 'human', status: 'open', escalated: { reason, at, ...(opts.messageId ? { messageId: new Types.ObjectId(opts.messageId) } : {}) } } },
    { returnDocument: 'after' },
  ).populate('customerId', 'fullName phone email').lean();
  if (!c) return;
  if (opts.messageId) await MessageModel.updateOne({ _id: opts.messageId, organizationId: orgId }, { $set: { needsHuman: { reason, at } } });
  const customer = c.customerId as { fullName?: string } | null;
  await publishRealtime(orgId, 'conversation.updated', { conversationId: id, escalated: true });
  await publishRealtime(orgId, 'conversation.escalated', { conversationId: id, reason, at, channel: c.channel, customerName: customer?.fullName ?? 'Customer', messageId: opts.messageId ?? null });
  bus.emit('conversation.escalated', { organizationId: orgId, conversationId: id, reason });
};

/** An agent saw the alert: the alarm stops for everyone; the escalation stays until the conversation is resolved or AI resumes. */
export const acknowledgeEscalation = async (orgId: string, id: string, userId: string) => {
  const c = await ConversationModel.findOneAndUpdate(
    { _id: id, organizationId: orgId, 'escalated.at': { $exists: true }, 'escalated.acknowledgedAt': { $exists: false } },
    { $set: { 'escalated.acknowledgedAt': new Date(), 'escalated.acknowledgedBy': new Types.ObjectId(userId) } },
    { returnDocument: 'after' },
  ).lean();
  if (c && !c.assignedTo) await ConversationModel.updateOne({ _id: id, assignedTo: { $exists: false } }, { assignedTo: new Types.ObjectId(userId) });
  if (!c && !(await ConversationModel.exists({ _id: id, organizationId: orgId }))) throw NotFound('Conversation');
  await publishRealtime(orgId, 'conversation.acknowledged', { conversationId: id, by: userId });
  await publishRealtime(orgId, 'conversation.updated', { conversationId: id });
  return { acknowledged: !!c };
};

/** A person takes the conversation: AI stays silent, it is assigned to them and any alert is acknowledged. */
export const takeOverConversation = async (orgId: string, id: string, userId: string) => {
  const c = await ConversationModel.findOneAndUpdate({ _id: id, organizationId: orgId }, { $set: { mode: 'human', assignedTo: new Types.ObjectId(userId), status: 'open' } }, { returnDocument: 'after' }).lean();
  if (!c) throw NotFound('Conversation');
  await acknowledgeEscalation(orgId, id, userId);
  return c;
};

/** Escalations nobody has acknowledged yet: what the alarm shows when an agent opens the dashboard. */
export const pendingEscalations = async (orgId: string) => {
  const items = await ConversationModel.find({ organizationId: orgId, 'escalated.at': { $exists: true }, 'escalated.acknowledgedAt': { $exists: false } })
    .sort({ 'escalated.at': -1 }).limit(50).select('channel escalated customerId lastMessagePreview').populate('customerId', 'fullName phone email').lean();
  return items.map((c) => ({
    conversationId: String(c._id), channel: c.channel, reason: c.escalated?.reason ?? '', at: c.escalated?.at,
    customerName: (c.customerId as { fullName?: string } | null)?.fullName ?? 'Customer', preview: c.lastMessagePreview ?? '',
  }));
};

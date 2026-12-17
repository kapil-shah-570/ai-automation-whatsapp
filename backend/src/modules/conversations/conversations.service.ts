import { Types } from 'mongoose';
import { ConversationModel } from './conversation.model';
import { MessageModel } from './message.model';
import { CustomerModel } from '../customers/customer.model';
import { NotFound } from '../../common/errors';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';
import { publishRealtime } from '../../events/realtime';
import { bus } from '../../events/bus';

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

export const listMessages = async (orgId: string, conversationId: string, q: { page: number; limit: number }) => {
  if (!(await ConversationModel.exists({ _id: conversationId, organizationId: orgId }))) throw NotFound('Conversation');
  const filter = { organizationId: orgId, conversationId };
  const [items, total] = await Promise.all([
    MessageModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('sentBy', 'fullName').lean(),
    MessageModel.countDocuments(filter),
  ]);
  return { items: items.reverse(), meta: pageMeta(q, total) };
};

export const updateConversation = async (orgId: string, id: string, patch: { status?: string; mode?: string; assignedTo?: string | null }) => {
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  if (patch.status) set.status = patch.status;
  if (patch.mode) { set.mode = patch.mode; if (patch.mode === 'ai') unset.escalated = 1; }
  if (patch.assignedTo === null) unset.assignedTo = 1;
  else if (patch.assignedTo) set.assignedTo = patch.assignedTo;
  const c = await ConversationModel.findOneAndUpdate({ _id: id, organizationId: orgId }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { returnDocument: 'after' }).lean();
  if (!c) throw NotFound('Conversation');
  await publishRealtime(orgId, 'conversation.updated', { conversationId: id });
  return c;
};

export const markConversationRead = async (orgId: string, id: string) => {
  await ConversationModel.updateOne({ _id: id, organizationId: orgId }, { unreadCount: 0 });
};

export const escalateConversation = async (orgId: string, id: string, reason: string) => {
  await ConversationModel.updateOne({ _id: id, organizationId: orgId }, { mode: 'human', status: 'open', escalated: { reason, at: new Date() } });
  await publishRealtime(orgId, 'conversation.updated', { conversationId: id, escalated: true });
  bus.emit('conversation.escalated', { organizationId: orgId, conversationId: id, reason });
};

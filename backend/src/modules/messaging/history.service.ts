import { Types } from 'mongoose';
import { MessageModel } from '../conversations/message.model';
import { CustomerModel } from '../customers/customer.model';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';

export interface HistoryQuery { page: number; limit: number; channel?: 'whatsapp' | 'email'; status?: string; direction?: 'inbound' | 'outbound'; search?: string; campaignId?: string }

/** Every message in and out (WhatsApp + email) with the contact and campaign it belongs to. */
export const messageHistory = async (orgId: string, q: HistoryQuery) => {
  const filter: Record<string, unknown> = { organizationId: new Types.ObjectId(orgId) };
  if (q.channel) filter.channel = q.channel;
  if (q.direction) filter.direction = q.direction;
  if (q.campaignId) filter.campaignId = new Types.ObjectId(q.campaignId);
  if (q.status === 'problem') filter.status = { $in: ['failed', 'blocked'] };
  else if (q.status) filter.status = q.status;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    const ids = await CustomerModel.find({ organizationId: orgId, $or: [{ fullName: rx }, { phone: rx }, { email: rx }] }).select('_id').limit(500).lean();
    filter.customerId = { $in: ids.map((c) => c._id) };
  }
  const [items, total] = await Promise.all([
    MessageModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit)
      .select('channel direction type body subject template status error source createdAt sentAt customerId campaignId conversationId')
      .populate('customerId', 'fullName phone email').populate('campaignId', 'name').lean(),
    MessageModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

import { Types } from 'mongoose';
import { MessageModel } from '../conversations/message.model';
import { CustomerModel } from '../customers/customer.model';
import { fileCondition } from '../customers/customer-filter';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';

/** importId: only people from one imported Excel/CSV file ('none' = people from no file). */
export interface HistoryFilter { channel?: 'whatsapp' | 'email'; direction?: 'inbound' | 'outbound'; search?: string; campaignId?: string; importId?: string }
export interface HistoryQuery extends HistoryFilter { page: number; limit: number; status?: string }

/** Simple status groups; any single message status works as a filter too. */
const GROUPS: Record<string, string[]> = { done: ['sent', 'delivered', 'read'], pending: ['queued', 'pending_approval'], problem: ['failed', 'blocked'] };

const historyFilter = async (orgId: string, q: HistoryFilter) => {
  const and: Record<string, unknown>[] = [{ organizationId: new Types.ObjectId(orgId) }];
  if (q.channel) and.push({ channel: q.channel });
  if (q.direction) and.push({ direction: q.direction });
  if (q.campaignId) and.push({ campaignId: new Types.ObjectId(q.campaignId) });
  if (q.importId) and.push({ customerId: { $in: await CustomerModel.find({ organizationId: orgId, ...fileCondition(q.importId) }).distinct('_id') } });
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    const people = await CustomerModel.find({ organizationId: orgId, $or: [{ fullName: rx }, { phone: rx }, { email: rx }] }).select('_id').limit(500).lean();
    and.push({ $or: [{ customerId: { $in: people.map((c) => c._id) } }, { subject: rx }] });
  }
  return { $and: and };
};

/** Every message in and out (WhatsApp + email) with the contact and campaign it belongs to. */
export const messageHistory = async (orgId: string, q: HistoryQuery) => {
  const filter = await historyFilter(orgId, q);
  if (q.status) filter.$and.push({ status: GROUPS[q.status] ? { $in: GROUPS[q.status] } : q.status });
  const [items, total] = await Promise.all([
    MessageModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit)
      .select('channel direction type body subject template status error source createdAt sentAt customerId campaignId conversationId interactive.deferredUntil')
      .populate('customerId', 'fullName phone email').populate('campaignId', 'name').lean(),
    MessageModel.countDocuments(filter),
  ]);
  return { items: items.map(({ interactive, ...m }) => ({ ...m, waitsUntil: m.status === 'queued' ? (interactive as { deferredUntil?: Date } | undefined)?.deferredUntil : undefined })), meta: pageMeta(q, total) };
};

/** How many messages are sent, waiting and failed, for the same filters as the list. */
export const historyCounts = async (orgId: string, q: HistoryFilter) => {
  const rows = await MessageModel.aggregate<{ _id: string; n: number }>([{ $match: await historyFilter(orgId, q) }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  const sum = (only?: string[]) => rows.reduce((t, r) => t + (!only || only.includes(r._id) ? r.n : 0), 0);
  return { all: sum(), done: sum(GROUPS.done), pending: sum(GROUPS.pending), problem: sum(GROUPS.problem) };
};

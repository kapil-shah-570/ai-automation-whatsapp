import { Types } from 'mongoose';
import { MessageModel } from '../conversations/message.model';
import { CustomerModel } from '../customers/customer.model';
import { fileCondition } from '../customers/customer-filter';
import { htmlToPlain } from '../knowledge-base/extract';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';

/** importId: only people from one imported Excel/CSV file ('none' = people from no file). */
export interface HistoryFilter { channel?: 'whatsapp' | 'email'; direction?: 'inbound' | 'outbound'; search?: string; campaignId?: string; importId?: string; /** Only the last N days. */ days?: number }
export interface HistoryQuery extends HistoryFilter { page: number; limit: number; status?: string }

/** Simple status groups; any single message status works as a filter too. */
const GROUPS: Record<string, string[]> = { done: ['sent', 'delivered', 'read'], pending: ['queued', 'pending_approval'], problem: ['failed', 'blocked'], arrived: ['delivered', 'read'] };
/** Emails that came back, or could not be sent for another reason (the same split as Email → Delivery). */
const RETURNED = ['BOUNCED', 'RETURNED'];
const statusCondition = (s: string) => {
  if (s === 'returned') return { status: 'failed', 'error.code': { $in: RETURNED } };
  if (s === 'not_sent') return { status: 'failed', 'error.code': { $nin: RETURNED } };
  return { status: GROUPS[s] ? { $in: GROUPS[s] } : s };
};

const historyFilter = async (orgId: string, q: HistoryFilter) => {
  const and: Record<string, unknown>[] = [{ organizationId: new Types.ObjectId(orgId) }];
  if (q.channel) and.push({ channel: q.channel });
  if (q.direction) and.push({ direction: q.direction });
  if (q.days) and.push({ createdAt: { $gte: new Date(Date.now() - q.days * 86_400_000) } });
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
  if (q.status) filter.$and.push(statusCondition(q.status));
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

// ---------- One line per person ----------

export const PEOPLE_SHOW = ['needs_reply', 'replied', 'no_reply', 'waiting', 'problem'] as const;
export type PeopleShow = (typeof PEOPLE_SHOW)[number];
export interface PeopleQuery { page: number; limit: number; show?: PeopleShow; channel?: 'whatsapp' | 'email'; search?: string; importId?: string; campaignId?: string }

interface PersonRow {
  _id: { customerId: Types.ObjectId; channel: 'whatsapp' | 'email' }; conversationId: Types.ObjectId; sent: number; received: number; waiting: number; notSent: number;
  lastAt: Date; lastMessageId: Types.ObjectId; lastSentAt?: Date; lastReceivedAt?: Date; needs_reply: boolean; replied: boolean; no_reply: boolean; problem: boolean;
}

/**
 * Everyone you wrote to or heard from, per channel, with where things stand:
 * needs_reply (they wrote last and no person or AI answered), replied (they answered something we sent),
 * no_reply (we wrote, nothing came back), waiting (messages still to go out), problem (the last message did not go out).
 */
export const peopleHistory = async (orgId: string, q: PeopleQuery) => {
  const and: Record<string, unknown>[] = [{ organizationId: new Types.ObjectId(orgId) }];
  if (q.channel) and.push({ channel: q.channel });
  if (q.importId) and.push({ customerId: { $in: await CustomerModel.find({ organizationId: orgId, ...fileCondition(q.importId) }).distinct('_id') } });
  if (q.campaignId) and.push({ customerId: { $in: await MessageModel.distinct('customerId', { organizationId: orgId, campaignId: q.campaignId }) } });
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    and.push({ customerId: { $in: await CustomerModel.find({ organizationId: orgId, $or: [{ fullName: rx }, { phone: rx }, { email: rx }] }).distinct('_id') } });
  }
  const out = { $eq: ['$direction', 'outbound'] };
  const went = { $and: [out, { $in: ['$status', GROUPS.done] }] };
  // The "please wait, connecting you with our team" message is not an answer.
  const answer = { $and: [out, { $in: ['$source', ['agent', 'ai']] }, { $not: [{ $in: ['$status', ['failed', 'blocked', 'cancelled']] }] }, { $ne: [{ $substrCP: [{ $ifNull: ['$idempotencyKey', ''] }, 0, 8] }, 'ai-hold-'] }] };
  const count = (cond: unknown) => ({ $sum: { $cond: [cond, 1, 0] } });
  const latest = (cond: unknown) => ({ $max: { $cond: [cond, '$createdAt', null] } });
  const show = q.show === 'waiting' ? { waiting: { $gt: 0 } } : q.show ? { [q.show]: true } : {};
  const [r] = await MessageModel.aggregate<{ counts: ({ all: number } & Record<PeopleShow, number>)[]; items: PersonRow[]; total: { n: number }[] }>([
    { $match: { $and: and } },
    { $group: {
      _id: { customerId: '$customerId', channel: '$channel' }, conversationId: { $last: '$conversationId' },
      sent: count(went), received: count({ $eq: ['$direction', 'inbound'] }), waiting: count({ $in: ['$status', GROUPS.pending] }), notSent: count({ $in: ['$status', GROUPS.problem] }),
      firstSentAt: { $min: { $cond: [went, '$createdAt', '$$REMOVE'] } }, lastSentAt: latest(went), lastReceivedAt: latest({ $eq: ['$direction', 'inbound'] }), lastAnswerAt: latest(answer),
      last: { $max: { at: '$createdAt', id: '$_id' } }, lastOut: { $max: { $cond: [out, { at: '$createdAt', status: '$status' }, null] } },
    } },
    { $lookup: { from: 'conversations', localField: 'conversationId', foreignField: '_id', pipeline: [{ $project: { status: 1 } }], as: 'convo' } },
    { $set: {
      lastAt: '$last.at', lastMessageId: '$last.id',
      // A conversation marked as resolved needs nothing more until the customer writes again.
      needs_reply: { $and: [{ $gt: ['$lastReceivedAt', null] }, { $gt: ['$lastReceivedAt', '$lastAnswerAt'] }, { $ne: [{ $first: '$convo.status' }, 'closed'] }] },
      replied: { $and: [{ $gt: ['$firstSentAt', null] }, { $gt: ['$lastReceivedAt', '$firstSentAt'] }] },
      no_reply: { $and: [{ $gt: ['$firstSentAt', null] }, { $not: [{ $gt: ['$lastReceivedAt', '$firstSentAt'] }] }] },
      problem: { $in: ['$lastOut.status', GROUPS.problem] },
    } },
    { $facet: {
      counts: [{ $group: { _id: null, all: { $sum: 1 }, needs_reply: count('$needs_reply'), replied: count('$replied'), no_reply: count('$no_reply'), waiting: count({ $gt: ['$waiting', 0] }), problem: count('$problem') } }],
      items: [{ $match: show }, { $sort: { lastAt: -1, _id: 1 } }, { $skip: toSkip(q) }, { $limit: q.limit }, { $project: { convo: 0, last: 0, lastOut: 0, firstSentAt: 0, lastAnswerAt: 0 } }],
      total: [{ $match: show }, { $count: 'n' }],
    } },
  ]).allowDiskUse(true);
  const items = r?.items ?? [];
  const [people, messages] = await Promise.all([
    CustomerModel.find({ organizationId: orgId, _id: { $in: items.map((i) => i._id.customerId) } }).select('fullName phone email').lean(),
    MessageModel.find({ _id: { $in: items.map((i) => i.lastMessageId) } }).select('direction body subject type template status source error').lean(),
  ]);
  const person = new Map(people.map((p) => [String(p._id), p])); const message = new Map(messages.map((m) => [String(m._id), m]));
  const c = r?.counts[0];
  return {
    items: items.map(({ _id, lastMessageId, ...i }) => {
      const m = message.get(String(lastMessageId));
      const text = m?.body && /<[a-z][^>]*>/i.test(m.body) ? htmlToPlain(m.body) : m?.body;
      return {
        ...i, id: `${_id.customerId}-${_id.channel}`, channel: _id.channel, customer: person.get(String(_id.customerId)) ?? null,
        last: m ? { direction: m.direction, status: m.status, source: m.source, error: m.error?.message, text: (m.subject || text || (m.template?.name ? `Template: ${m.template.name}` : `[${m.type}]`)).slice(0, 160) } : null,
      };
    }),
    meta: { ...pageMeta(q, r?.total[0]?.n ?? 0), counts: { all: c?.all ?? 0, needs_reply: c?.needs_reply ?? 0, replied: c?.replied ?? 0, no_reply: c?.no_reply ?? 0, waiting: c?.waiting ?? 0, problem: c?.problem ?? 0 } },
  };
};

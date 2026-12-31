import { Types } from 'mongoose';
import { CustomerModel } from '../customers/customer.model';
import { MessageModel } from '../conversations/message.model';
import { CampaignModel } from './campaign.model';
import { audienceFilter, skippedChecks } from './campaigns.service';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';
import { NotFound } from '../../common/errors';

type Channel = 'whatsapp' | 'email';
type Purpose = 'marketing' | 'service';

export interface PreviewQuery {
  channel: Channel;
  audience: Parameters<typeof audienceFilter>[1];
  purpose: Purpose;
  /** The WhatsApp message is free text or an instant template: only people who wrote in the last 24 hours get it. */
  needsWindow?: boolean;
  show?: 'all' | 'will' | 'skipped';
  search?: string;
  page: number;
  limit: number;
}

const DAY = 24 * 3600_000;

/** Conditions a contact must meet to get the message (the same rules that are checked again when it is sent). */
const willGetConditions = (q: Pick<PreviewQuery, 'channel' | 'purpose' | 'needsWindow' | 'audience'>): Record<string, unknown>[] => [
  q.channel === 'email' ? { email: { $nin: [null, ''] } } : { phone: { $nin: [null, ''] } },
  ...(q.channel === 'email' ? [{ 'emailCheck.status': { $nin: skippedChecks(q.audience.skipRisky) } }] : []),
  { 'communicationPreferences.doNotContact': { $ne: true } },
  { [`consent.${q.channel}.status`]: q.purpose === 'marketing' ? 'opted_in' : { $ne: 'opted_out' } },
  ...(q.channel === 'whatsapp' && q.needsWindow ? [{ lastInboundAt: { $gte: new Date(Date.now() - DAY) } }] : []),
];

type Row = { emailCheck?: { status?: string | null; reason?: string | null } | null; phone?: string | null; email?: string | null; lastInboundAt?: Date | null; consent?: Record<string, { status?: string } | undefined> | null; communicationPreferences?: { doNotContact?: boolean | null } | null };

/** Why one contact will not get it, in plain words (null when they will). */
export const skipReason = (c: Row, q: Pick<PreviewQuery, 'channel' | 'purpose' | 'needsWindow'> & { audience?: { skipRisky?: boolean | null } }): string | null => {
  if (q.channel === 'email' ? !c.email : !c.phone) return q.channel === 'email' ? 'No email address' : 'No phone number';
  if (c.communicationPreferences?.doNotContact) return 'Marked do-not-contact';
  const consent = c.consent?.[q.channel]?.status ?? 'unknown';
  if (consent === 'opted_out') return 'Unsubscribed';
  if (q.channel === 'email' && skippedChecks(q.audience?.skipRisky).includes(c.emailCheck?.status ?? '')) return `${c.emailCheck!.status === 'bad' ? 'Email address does not work' : 'Risky email address'}: ${c.emailCheck!.reason ?? ''}`;
  if (q.purpose === 'marketing' && consent !== 'opted_in') return 'Not marked as agreed to promotions';
  if (q.channel === 'whatsapp' && q.needsWindow && !(c.lastInboundAt && Date.now() - new Date(c.lastInboundAt).getTime() < DAY)) return 'Has not messaged you in the last 24 hours';
  return null;
};

/** Every contact in the selection, with whether they will get the message and why not. */
export const previewAudience = async (orgId: string, q: PreviewQuery) => {
  const base = await audienceFilter(orgId, q.audience, q.channel);
  const will = { $and: willGetConditions(q) };
  const and: Record<string, unknown>[] = [base];
  if (q.show === 'will') and.push(will);
  if (q.show === 'skipped') and.push({ $nor: [will] });
  if (q.search?.trim()) {
    const rx = new RegExp(escapeRegex(q.search.trim()), 'i');
    and.push({ $or: [{ fullName: rx }, { phone: rx }, { email: rx }] });
  }
  const filter = { $and: and };
  const [items, total, willTotal, allTotal] = await Promise.all([
    CustomerModel.find(filter).sort({ lastInboundAt: -1, fullName: 1 }).skip(toSkip(q)).limit(q.limit)
      .select('emailCheck fullName phone email tags lastInboundAt lastContactedAt consent communicationPreferences').lean({ flattenMaps: true }),
    CustomerModel.countDocuments(filter),
    CustomerModel.countDocuments({ $and: [base, will] }),
    CustomerModel.countDocuments(base),
  ]);
  return {
    items: items.map((c) => {
      const reason = skipReason(c as Row, q);
      return {
        _id: String(c._id), fullName: c.fullName, phone: c.phone, email: c.email, tags: c.tags,
        lastInboundAt: c.lastInboundAt, lastContactedAt: c.lastContactedAt,
        consent: (c.consent as Row['consent'])?.[q.channel]?.status ?? 'unknown',
        willGet: !reason, reason,
      };
    }),
    meta: { ...pageMeta(q, total), willGet: willTotal, skipped: allTotal - willTotal, selected: allTotal },
  };
};

export const FOLLOW_UP_GROUPS = ['all', 'delivered', 'read', 'not_read', 'failed'] as const;
export type FollowUpGroup = (typeof FOLLOW_UP_GROUPS)[number];

/** The people an earlier send reached (or did not), to send them another message. */
export const followUpAudience = async (orgId: string, campaignId: string, group: FollowUpGroup) => {
  const c = await CampaignModel.findOne({ _id: campaignId, organizationId: orgId }).select('name channel').lean();
  if (!c) throw NotFound('Campaign');
  const status: Record<string, unknown> | string = group === 'delivered' ? { $in: ['delivered', 'read'] }
    : group === 'read' ? 'read'
      : group === 'not_read' ? { $in: ['sent', 'delivered'] }
        : group === 'failed' ? { $in: ['failed', 'blocked'] }
          : { $nin: ['cancelled'] };
  const ids = await MessageModel.distinct('customerId', { organizationId: new Types.ObjectId(orgId), campaignId: new Types.ObjectId(campaignId), status } as never);
  return { campaign: { _id: String(c._id), name: c.name, channel: c.channel }, group, customerIds: ids.slice(0, 10_000).map(String), total: ids.length };
};

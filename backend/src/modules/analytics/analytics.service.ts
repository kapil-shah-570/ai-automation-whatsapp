import { Types } from 'mongoose';
import { CustomerModel } from '../customers/customer.model';
import { MessageModel } from '../conversations/message.model';
import { ConversationModel } from '../conversations/conversation.model';
import { CampaignModel } from '../campaigns/campaign.model';
import { AiInteractionModel } from '../ai/ai-interaction.model';
import { WorkflowRunModel } from '../automation/workflow.model';
import { SocialPostModel } from '../social/social-post.model';
import { ApprovalModel } from '../approvals/approval.model';
import { TaskModel } from '../crm/task.model';
import { OrganizationModel } from '../organizations/organization.model';

/**
 * Dashboard analytics computed live from MongoDB aggregations (no stored or hardcoded figures).
 * Days are bucketed in the organization's time zone.
 */
const toMap = (rows: { _id: string | null; n: number }[]) => Object.fromEntries(rows.map((r) => [r._id ?? 'unknown', r.n]));

export const overview = async (orgId: string, days = 30) => {
  const org = new Types.ObjectId(orgId);
  const since = new Date(Date.now() - days * 86400_000);
  const tz = ((await OrganizationModel.findById(orgId).select('settings.timezone').lean())?.settings?.timezone as string | undefined) || 'UTC';
  const day = (field: string) => ({ $dateToString: { format: '%Y-%m-%d', date: `$${field}`, timezone: tz } });
  const inRange = { organizationId: org, createdAt: { $gte: since } };

  const [
    customersTotal, customersNew, byLeadStatus, bySource, consent,
    msgByChannelStatus, msgDaily, customersDaily,
    convOpen, convEscalated, convAi,
    campaigns, campaignTotals,
    aiByAction, aiAvgConfidence,
    runsByStatus, socialByStatus, approvalsPending, tasksOpen, tasksOverdue,
  ] = await Promise.all([
    CustomerModel.countDocuments({ organizationId: org, archivedAt: null }),
    CustomerModel.countDocuments({ ...inRange, archivedAt: null }),
    CustomerModel.aggregate([{ $match: { organizationId: org, archivedAt: null } }, { $group: { _id: '$leadStatus', n: { $sum: 1 } } }]),
    CustomerModel.aggregate([{ $match: inRange }, { $group: { _id: '$source', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }]),
    CustomerModel.aggregate([{ $match: { organizationId: org, archivedAt: null } }, { $group: { _id: null, whatsapp: { $sum: { $cond: [{ $eq: ['$consent.whatsapp.status', 'opted_in'] }, 1, 0] } }, email: { $sum: { $cond: [{ $eq: ['$consent.email.status', 'opted_in'] }, 1, 0] } }, optedOut: { $sum: { $cond: [{ $or: [{ $eq: ['$consent.whatsapp.status', 'opted_out'] }, { $eq: ['$consent.email.status', 'opted_out'] }] }, 1, 0] } } } }]),
    MessageModel.aggregate([{ $match: inRange }, { $group: { _id: { c: '$channel', d: '$direction', s: '$status' }, n: { $sum: 1 } } }]),
    MessageModel.aggregate([{ $match: inRange }, { $group: { _id: { d: day('createdAt'), dir: '$direction' }, n: { $sum: 1 } } }, { $sort: { '_id.d': 1 } }]),
    CustomerModel.aggregate([{ $match: inRange }, { $group: { _id: day('createdAt'), n: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    ConversationModel.countDocuments({ organizationId: org, status: { $in: ['open', 'pending'] } }),
    ConversationModel.countDocuments({ organizationId: org, status: { $in: ['open', 'pending'] }, 'escalated.at': { $exists: true } }),
    ConversationModel.countDocuments({ organizationId: org, status: { $in: ['open', 'pending'] }, mode: 'ai' }),
    CampaignModel.aggregate([{ $match: { organizationId: org } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    CampaignModel.aggregate([{ $match: { organizationId: org, launchedAt: { $gte: since } } }, { $group: { _id: null, targeted: { $sum: '$stats.targeted' }, sent: { $sum: '$stats.sent' }, delivered: { $sum: '$stats.delivered' }, read: { $sum: '$stats.read' }, failed: { $sum: '$stats.failed' }, blocked: { $sum: '$stats.blocked' } } }]),
    AiInteractionModel.aggregate([{ $match: inRange }, { $group: { _id: '$action', n: { $sum: 1 } } }]),
    AiInteractionModel.aggregate([{ $match: { ...inRange, confidence: { $type: 'number' } } }, { $group: { _id: null, avg: { $avg: '$confidence' }, up: { $sum: { $cond: [{ $eq: ['$feedback.rating', 'up'] }, 1, 0] } }, down: { $sum: { $cond: [{ $eq: ['$feedback.rating', 'down'] }, 1, 0] } } } }]),
    WorkflowRunModel.aggregate([{ $match: inRange }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    SocialPostModel.aggregate([{ $match: inRange }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ApprovalModel.countDocuments({ organizationId: org, status: 'pending' }),
    TaskModel.countDocuments({ organizationId: org, status: 'open' }),
    TaskModel.countDocuments({ organizationId: org, status: 'open', dueAt: { $lt: new Date() } }),
  ]);

  const channels: Record<string, { outbound: number; inbound: number; delivered: number; read: number; failed: number; blocked: number }> = {};
  for (const r of msgByChannelStatus as { _id: { c: string; d: string; s: string }; n: number }[]) {
    const c = (channels[r._id.c] ??= { outbound: 0, inbound: 0, delivered: 0, read: 0, failed: 0, blocked: 0 });
    if (r._id.d === 'inbound') { c.inbound += r.n; continue; }
    if (r._id.s === 'blocked' || r._id.s === 'cancelled' || r._id.s === 'pending_approval') { if (r._id.s === 'blocked') c.blocked += r.n; continue; }
    c.outbound += r.n;
    if (['delivered', 'read'].includes(r._id.s)) c.delivered += r.n;
    if (r._id.s === 'read') c.read += r.n;
    if (r._id.s === 'failed') c.failed += r.n;
  }
  const series: Record<string, { date: string; outbound: number; inbound: number; newCustomers: number }> = {};
  const ensure = (d: string) => (series[d] ??= { date: d, outbound: 0, inbound: 0, newCustomers: 0 });
  for (const r of msgDaily as { _id: { d: string; dir: 'inbound' | 'outbound' }; n: number }[]) ensure(r._id.d)[r._id.dir] += r.n;
  for (const r of customersDaily as { _id: string; n: number }[]) ensure(r._id).newCustomers += r.n;

  const ai = toMap(aiByAction);
  const aiTotal = Object.values(ai).reduce((a, b) => a + b, 0);
  const ct = campaignTotals[0] ?? { targeted: 0, sent: 0, delivered: 0, read: 0, failed: 0, blocked: 0 };
  return {
    days, timezone: tz, generatedAt: new Date(),
    customers: { total: customersTotal, newInPeriod: customersNew, byLeadStatus: toMap(byLeadStatus), bySource: toMap(bySource), consent: { whatsappOptedIn: consent[0]?.whatsapp ?? 0, emailOptedIn: consent[0]?.email ?? 0, optedOut: consent[0]?.optedOut ?? 0 } },
    messages: { channels, daily: Object.values(series).sort((a, b) => a.date.localeCompare(b.date)) },
    conversations: { open: convOpen, escalated: convEscalated, aiMode: convAi },
    campaigns: { byStatus: toMap(campaigns), period: { targeted: ct.targeted ?? 0, sent: ct.sent ?? 0, delivered: ct.delivered ?? 0, read: ct.read ?? 0, failed: ct.failed ?? 0, blocked: ct.blocked ?? 0 } },
    ai: { byAction: ai, total: aiTotal, automationRate: aiTotal ? (ai.auto_sent ?? 0) / aiTotal : null, escalationRate: aiTotal ? (ai.escalated ?? 0) / aiTotal : null, avgConfidence: aiAvgConfidence[0]?.avg ?? null, feedback: { up: aiAvgConfidence[0]?.up ?? 0, down: aiAvgConfidence[0]?.down ?? 0 } },
    automation: { runsByStatus: toMap(runsByStatus) },
    social: { postsByStatus: toMap(socialByStatus) },
    work: { approvalsPending, tasksOpen, tasksOverdue },
  };
};

import { Types } from 'mongoose';
import { CustomerModel } from '../../customers/customer.model';
import { MessageModel } from '../../conversations/message.model';
import { IntegrationModel } from '../../integrations/integration.model';
import { OrganizationModel } from '../../organizations/organization.model';
import { EMAIL_PROVIDERS } from '../providers/email.providers';
import { openTrackingPossible } from './open-tracking';

/** Can the app learn that emails from this sender came back? */
const senderReturns = async (orgId: string) => {
  const docs = await IntegrationModel.find({ organizationId: orgId, provider: { $in: [...EMAIL_PROVIDERS, 'mailbox'] }, status: 'connected' }).select('provider accountKey config').lean();
  const read = new Set(docs.filter((d) => d.provider === 'mailbox').map((d) => d.accountKey.toLowerCase()));
  return Promise.all(docs.filter((d) => d.provider !== 'mailbox').map(async (d) => {
    const address = String((d.config as { fromEmail?: string })?.fromEmail ?? d.accountKey).toLowerCase();
    const reports = d.provider === 'resend' || d.provider === 'ses';
    const sees = reports
      ? !!(await MessageModel.exists({ organizationId: orgId, channel: 'email', direction: 'outbound', 'interactive.provider': d.provider, $or: [{ deliveredAt: { $ne: null } }, { 'error.code': 'BOUNCED' }] }))
      : read.has(address);
    return { address, provider: d.provider, seesReturns: sees, fix: sees ? null : reports ? 'webhook' : 'mailbox' };
  }));
};

/** Contacts by how good their address is, and what happened to the emails of the last days. */
export const emailHealth = async (orgId: string, days: number) => {
  const org = new Types.ObjectId(orgId);
  const [contacts, messages, senders, settings] = await Promise.all([
    CustomerModel.aggregate<{ _id: string | null; n: number }>([{ $match: { organizationId: org, archivedAt: null, email: { $type: 'string' } } }, { $group: { _id: '$emailCheck.status', n: { $sum: 1 } } }]),
    MessageModel.aggregate<{ _id: { status: string; code?: string }; n: number }>([
      { $match: { organizationId: org, channel: 'email', direction: 'outbound', createdAt: { $gte: new Date(Date.now() - days * 86_400_000) } } },
      { $group: { _id: { status: '$status', code: '$error.code' }, n: { $sum: 1 } } },
    ]),
    senderReturns(orgId),
    OrganizationModel.findById(orgId).select('settings.emailOpenTracking').lean(),
  ]);
  const c = (...s: (string | null)[]) => contacts.filter((r) => s.includes(r._id ?? null)).reduce((t, r) => t + r.n, 0);
  const m = (status: string[], codes?: string[]) => messages.filter((r) => status.includes(r._id.status) && (!codes || codes.includes(r._id.code ?? ''))).reduce((t, r) => t + r.n, 0);
  const returned = m(['failed'], ['BOUNCED', 'RETURNED']);
  return {
    contacts: { verified: c('verified'), ok: c('ok'), risky: c('risky'), bad: c('bad'), unchecked: c(null, 'unknown'), waiting: c(null) },
    delivery: { days, arrived: m(['delivered', 'read']), opened: m(['read']), sent: m(['sent']), returned, failed: m(['failed']) - returned, skipped: m(['blocked']), skippedBad: m(['blocked'], ['BAD_EMAIL', 'RISKY_EMAIL', 'SUPPRESSED']), waiting: m(['queued', 'pending_approval']) },
    senders,
    openTracking: { on: !!settings?.settings?.emailOpenTracking, possible: openTrackingPossible() },
  };
};

import { IntegrationModel } from '../../integrations/integration.model';
import { IntegrationNotConfigured } from '../../../common/errors';
import { EMAIL_PROVIDERS, FREE_MAIL_DOMAINS } from '../providers/email.providers';

/**
 * Which account an email is sent from.
 * When the user does not choose, the best connected sender is used (not simply the oldest one):
 *   1. a sending service on your own domain (Resend, Amazon SES): made for bulk mail, best inbox placement;
 *   2. your own-domain mailbox (SMTP / Gmail API on e.g. info@yourbusiness.com);
 *   3. a personal mailbox (gmail.com, yahoo.com…): about 500 emails a day and bulk mail often lands in spam.
 * Equal senders: the one connected first.
 */
type SenderDoc = { provider: string; accountKey: string; config?: unknown; createdAt?: Date };

const fromAddress = (d: SenderDoc) => String((d.config as { fromEmail?: string } | undefined)?.fromEmail ?? d.accountKey).toLowerCase();
const isPersonalAddress = (email: string) => FREE_MAIL_DOMAINS.has(email.split('@')[1] ?? '');

/** Lower is better. */
export const senderRank = (d: SenderDoc) => (isPersonalAddress(fromAddress(d)) ? 20 : 0) + (d.provider === 'resend' || d.provider === 'ses' ? 0 : 10);

export const bestSender = <T extends SenderDoc>(docs: T[]) =>
  [...docs].sort((a, b) => senderRank(a) - senderRank(b) || (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0))[0];

/** The chosen sender account (provider + accountKey), or the best connected one. */
export const resolveEmailAccount = async (orgId: string, provider?: string, accountKey?: string) => {
  const filter: Record<string, unknown> = { organizationId: orgId, provider: provider ? provider : { $in: EMAIL_PROVIDERS }, status: 'connected' };
  if (accountKey) filter.accountKey = accountKey;
  const docs = await IntegrationModel.find(filter).select('provider accountKey config createdAt').lean();
  const doc = bestSender(docs as SenderDoc[]);
  if (!doc) {
    const brokenFilter: Record<string, unknown> = { ...filter }; delete brokenFilter.status;
    const broken = await IntegrationModel.find(brokenFilter).select('provider lastError').lean();
    throw IntegrationNotConfigured('Email', { providers: EMAIL_PROVIDERS }, broken.length
      ? `No working email sender. ${broken.map((b) => `${b.provider}: ${b.lastError ?? 'not working'}`).join(' · ')}. Fix it on the Connections page.`
      : 'No email sender is connected yet. Connect one on the Connections page.');
  }
  return { provider: doc.provider as (typeof EMAIL_PROVIDERS)[number], accountKey: doc.accountKey };
};

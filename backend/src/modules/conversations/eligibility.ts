import { MessageModel } from './message.model';
import { OrganizationModel } from '../organizations/organization.model';

export type Purpose = 'service' | 'marketing';
export interface EligibilityResult { ok: boolean; reason?: string; code?: string }

interface CustomerLike {
  _id: unknown; phone?: string | null; email?: string | null; lastInboundAt?: Date | null;
  consent?: { whatsapp?: { status?: string | null } | null; email?: { status?: string | null } | null } | null;
  communicationPreferences?: { doNotContact?: boolean | null } | null;
}

const WINDOW_MS = 24 * 60 * 60 * 1000;
export const withinServiceWindow = (lastInboundAt?: Date | null) => !!lastInboundAt && Date.now() - new Date(lastInboundAt).getTime() < WINDOW_MS;

/** Frequency cap applies to marketing (campaign/workflow) messages across channels. */
export const frequencyCapReached = async (orgId: string, customerId: unknown) => {
  const org = await OrganizationModel.findById(orgId).select('settings.messaging').lean();
  const cap = org?.settings?.messaging?.maxMessagesPerCustomerPerWeek ?? 3;
  if (cap <= 0) return false;
  const count = await MessageModel.countDocuments({
    organizationId: orgId, customerId: customerId as never, direction: 'outbound', source: { $in: ['campaign', 'workflow'] },
    status: { $in: ['queued', 'sent', 'delivered', 'read'] }, createdAt: { $gte: new Date(Date.now() - 7 * 86400_000) },
  });
  return count >= cap;
};

/**
 * WhatsApp policy checks:
 * - phone number present; not do-not-contact; not opted out
 * - marketing requires explicit opt-in and respects the frequency cap
 * - free-form (non-template) messages only inside the 24h customer service window
 */
export const checkWhatsAppEligibility = async (orgId: string, c: CustomerLike, opts: { purpose: Purpose; isTemplate: boolean; allowOptedOut?: boolean }): Promise<EligibilityResult> => {
  if (!c.phone) return { ok: false, code: 'NO_PHONE', reason: 'Customer has no phone number' };
  if (c.communicationPreferences?.doNotContact) return { ok: false, code: 'DO_NOT_CONTACT', reason: 'Customer is marked do-not-contact' };
  const consent = c.consent?.whatsapp?.status ?? 'unknown';
  // allowOptedOut: only for the one-time system confirmation of an opt-out ("You have been unsubscribed").
  if (consent === 'opted_out' && !opts.allowOptedOut) return { ok: false, code: 'OPTED_OUT', reason: 'Customer opted out of WhatsApp messages' };
  if (opts.purpose === 'marketing') {
    if (consent !== 'opted_in') return { ok: false, code: 'NO_CONSENT', reason: 'Marketing messages require WhatsApp opt-in consent' };
    if (!opts.isTemplate && !withinServiceWindow(c.lastInboundAt)) return { ok: false, code: 'TEMPLATE_REQUIRED', reason: 'Outside the 24-hour window: an approved template is required' };
    if (await frequencyCapReached(orgId, c._id)) return { ok: false, code: 'FREQUENCY_CAP', reason: 'Weekly marketing frequency limit reached for this customer' };
    return { ok: true };
  }
  if (!opts.isTemplate && !withinServiceWindow(c.lastInboundAt)) return { ok: false, code: 'TEMPLATE_REQUIRED', reason: 'Outside the 24-hour customer service window: use an approved template' };
  return { ok: true };
};

export const checkEmailEligibility = async (orgId: string, c: CustomerLike, opts: { purpose: Purpose }): Promise<EligibilityResult> => {
  if (!c.email) return { ok: false, code: 'NO_EMAIL', reason: 'Customer has no email address' };
  if (c.communicationPreferences?.doNotContact) return { ok: false, code: 'DO_NOT_CONTACT', reason: 'Customer is marked do-not-contact' };
  const consent = c.consent?.email?.status ?? 'unknown';
  if (consent === 'opted_out') return { ok: false, code: 'OPTED_OUT', reason: 'Customer unsubscribed from email' };
  if (opts.purpose === 'marketing') {
    if (consent !== 'opted_in') return { ok: false, code: 'NO_CONSENT', reason: 'Marketing email requires opt-in consent' };
    if (await frequencyCapReached(orgId, c._id)) return { ok: false, code: 'FREQUENCY_CAP', reason: 'Weekly marketing frequency limit reached for this customer' };
  }
  return { ok: true };
};

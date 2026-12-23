import { CustomerModel } from '../customers/customer.model';
import { MessageModel } from '../conversations/message.model';
import { OrganizationModel } from '../organizations/organization.model';
import { queueWhatsAppMessage } from '../whatsapp/whatsapp.service';
import type { WaOutbound } from '../whatsapp/whatsapp.client';
import { queueEmail } from '../email/sending/email.service';
import { normalizePhone } from '../../common/utils/phone';
import { AppError, BadRequest, NotFound, Unprocessable } from '../../common/errors';
import { getIntegration } from '../integrations/integrations.service';
import type { WaConfig, WaCredentials } from '../whatsapp/whatsapp.client';

const TEST_TAG = 'test-contact';

/** Finds or creates a contact for the tester's own phone/email (tagged so it is easy to spot and remove). */
const testContact = async (orgId: string, channel: 'whatsapp' | 'email', to: string, name?: string) => {
  if (channel === 'whatsapp') {
    const country = (await OrganizationModel.findById(orgId).select('settings.defaultCountry').lean())?.settings?.defaultCountry ?? undefined;
    const phone = normalizePhone(to, country);
    if (!phone) throw BadRequest('That phone number does not look right. Include the country code, e.g. +9779812345678.');
    return CustomerModel.findOneAndUpdate(
      { organizationId: orgId, phone },
      { $setOnInsert: { organizationId: orgId, phone, fullName: name || 'Test contact (me)', source: 'manual' }, $addToSet: { tags: TEST_TAG } },
      { upsert: true, returnDocument: 'after' },
    ).lean();
  }
  const email = to.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw BadRequest('That email address does not look right.');
  return CustomerModel.findOneAndUpdate(
    { organizationId: orgId, email },
    { $setOnInsert: { organizationId: orgId, email, fullName: name || 'Test contact (me)', source: 'manual' }, $addToSet: { tags: TEST_TAG } },
    { upsert: true, returnDocument: 'after' },
  ).lean();
};

export interface TestSendInput {
  channel: 'whatsapp' | 'email';
  to: string;
  name?: string;
  whatsapp?: WaOutbound;
  email?: { subject: string; html?: string; text?: string; provider?: string; accountKey?: string };
}

/**
 * Instant templates reach only people who wrote to the business in the last 24 hours. For a test that means the tester:
 * one "Hi" from their own WhatsApp to the business number opens the window. Give them a link that does exactly that.
 */
const explainWindow = async (orgId: string, err: unknown) => {
  const code = (err as AppError).details && ((err as AppError).details as { code?: string }).code;
  if (code !== 'INSTANT_OUTSIDE_WINDOW' && code !== 'TEMPLATE_REQUIRED') return err;
  const cfg = await getIntegration<WaCredentials, WaConfig>(orgId, 'whatsapp', 'default', { allowError: true }).then((i) => i.config).catch(() => null);
  const digits = (cfg?.displayPhone ?? '').replace(/\D/g, '');
  const chatLink = digits ? `https://wa.me/${digits}?text=${encodeURIComponent('Hi')}` : undefined;
  return Unprocessable(
    `WhatsApp has not let your business message this number yet. Written messages and instant templates (no approval) reach only people who messaged your business in the last 24 hours. Send "Hi" from your WhatsApp to ${cfg?.displayPhone ? `your business number ${cfg.displayPhone}` : 'your business number'}, then press Test again: it then works for 24 hours. To reach anyone at any time, use a template approved by WhatsApp.`,
    { code, chatLink, businessPhone: cfg?.displayPhone },
  );
};

/** Sends one real message to the person testing, through the same pipeline as a campaign. */
export const sendTest = async (orgId: string, userId: string, input: TestSendInput) => {
  const c = await testContact(orgId, input.channel, input.to, input.name);
  if (!c) throw NotFound('Contact');
  const r = input.channel === 'whatsapp'
    ? await queueWhatsAppMessage({ organizationId: orgId, customerId: String(c._id), source: 'agent', purpose: 'service', sentBy: userId, message: input.whatsapp!, personalize: true, throwIfBlocked: true }).catch(async (err) => { throw await explainWindow(orgId, err); })
    : await queueEmail({ organizationId: orgId, customerId: String(c._id), source: 'agent', purpose: 'service', sentBy: userId, subject: input.email!.subject, html: input.email!.html ?? '', text: input.email!.text, provider: input.email!.provider, accountKey: input.email!.accountKey, throwIfBlocked: true });
  return { messageId: String(r.message!._id), contactId: String(c._id) };
};

/** Current delivery status of a test message, in plain words. */
export const testStatus = async (orgId: string, messageId: string) => {
  const m = await MessageModel.findOne({ _id: messageId, organizationId: orgId }).select('status error channel').lean();
  if (!m) throw NotFound('Message');
  return { status: m.status, error: m.error?.message ?? null, channel: m.channel };
};

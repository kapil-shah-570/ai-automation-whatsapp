import { CustomerModel } from '../customers/customer.model';
import { MessageModel } from '../conversations/message.model';
import { OrganizationModel } from '../organizations/organization.model';
import { queueWhatsAppMessage } from '../whatsapp/whatsapp.service';
import type { WaOutbound } from '../whatsapp/whatsapp.client';
import { queueEmail } from '../email/email.service';
import { normalizePhone } from '../../common/utils/phone';
import { BadRequest, NotFound } from '../../common/errors';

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
  email?: { subject: string; html: string; text?: string };
}

/** Sends one real message to the person testing, through the same pipeline as a campaign. */
export const sendTest = async (orgId: string, userId: string, input: TestSendInput) => {
  const c = await testContact(orgId, input.channel, input.to, input.name);
  if (!c) throw NotFound('Contact');
  const r = input.channel === 'whatsapp'
    ? await queueWhatsAppMessage({ organizationId: orgId, customerId: String(c._id), source: 'agent', purpose: 'service', sentBy: userId, message: input.whatsapp!, personalize: true, throwIfBlocked: true })
    : await queueEmail({ organizationId: orgId, customerId: String(c._id), source: 'agent', purpose: 'service', sentBy: userId, subject: input.email!.subject, html: input.email!.html, text: input.email!.text, throwIfBlocked: true });
  return { messageId: String(r.message!._id), contactId: String(c._id) };
};

/** Current delivery status of a test message, in plain words. */
export const testStatus = async (orgId: string, messageId: string) => {
  const m = await MessageModel.findOne({ _id: messageId, organizationId: orgId }).select('status error channel').lean();
  if (!m) throw NotFound('Message');
  return { status: m.status, error: m.error?.message ?? null, channel: m.channel };
};

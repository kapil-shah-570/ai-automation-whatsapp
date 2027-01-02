import { IntegrationModel } from '../integrations/integration.model';
import { EMAIL_PROVIDERS } from '../email/providers/email.providers';
import { getProviderDef } from '../integrations/provider-registry';
import { CustomerModel } from '../customers/customer.model';
import { MessageModel } from '../conversations/message.model';
import { WhatsAppTemplateModel } from '../whatsapp/whatsapp-template.model';
import { KnowledgeDocumentModel } from '../knowledge-base/knowledge.model';
import { OrganizationModel } from '../organizations/organization.model';
import { decryptJson } from '../../common/utils/crypto';
import { env } from '../../config/env';


export interface SetupStep { key: string; title: string; hint: string; href: string; done: boolean; optional?: boolean }

/** Plain-language "getting started" checklist computed from real data (nothing hardcoded). */
export const setupStatus = async (orgId: string) => {
  const [integrations, contacts, templates, knowledge, org, delivered] = await Promise.all([
    IntegrationModel.find({ organizationId: orgId, status: { $ne: 'disconnected' } }).select('+credentials provider accountKey status lastError').lean(),
    CustomerModel.countDocuments({ organizationId: orgId }),
    WhatsAppTemplateModel.countDocuments({ organizationId: orgId, status: 'APPROVED' }),
    KnowledgeDocumentModel.countDocuments({ organizationId: orgId }),
    OrganizationModel.findById(orgId).select('settings.ai').lean(),
    MessageModel.exists({ organizationId: orgId, direction: 'outbound', status: { $in: ['sent', 'delivered', 'read'] } }),
  ]);
  const ok = (p: string[]) => integrations.some((i) => p.includes(i.provider) && i.status === 'connected');
  const ai = (org?.settings as { ai?: { autoReplyEnabled?: boolean; emailAutoReplyEnabled?: boolean } } | undefined)?.ai;

  const steps: SetupStep[] = [
    { key: 'whatsapp', title: 'Connect WhatsApp Business', hint: 'Paste 4 details from Meta: phone number ID, business account ID, a permanent token and the app secret.', href: '/integrations', done: ok(['whatsapp']) },
    { key: 'email', title: 'Connect an email sender', hint: 'Gmail, cPanel or any other mailbox for a few hundred a day, or Resend / Amazon SES with your own domain for thousands.', href: '/integrations', done: ok(EMAIL_PROVIDERS) },
    { key: 'ai', title: 'Connect an AI (OpenAI, Gemini, Grok, Meta AI or Ollama)', hint: 'Only an API key is needed. It writes replies and drafts messages.', href: '/integrations', done: ok(['openai', 'gemini', 'grok', 'meta_ai', 'ollama', 'openai_compatible']) },
    { key: 'contacts', title: 'Add your contacts', hint: 'Upload an Excel or CSV file with names and phone numbers or emails.', href: '/imports', done: contacts > 0 },
    { key: 'templates', title: 'Get a WhatsApp template approved', hint: 'Meta must approve a message before you can send it to many people. Create one and press Sync.', href: '/whatsapp', done: templates > 0 },
    { key: 'knowledge', title: 'Teach the AI about your business', hint: 'Add prices, timings, FAQs and policies so the AI answers like your staff.', href: '/knowledge-base', done: knowledge > 0 },
    { key: 'autoreply', title: 'Turn on AI auto-reply', hint: 'The AI answers customer questions on WhatsApp and email, and hands hard ones to you.', href: '/ai-setup', done: !!(ai?.autoReplyEnabled || ai?.emailAutoReplyEnabled) },
    { key: 'firstSend', title: 'Send a test to yourself', hint: 'On the Send page, use "Send a test to me" to see exactly what customers receive.', href: '/send/whatsapp', done: !!delivered },
  ];
  const problems = integrations
    .filter((i) => i.status === 'error' || i.status === 'expired')
    .map((i) => ({ provider: i.provider, label: getProviderDef(i.provider)?.label ?? i.provider, account: i.accountKey, message: i.lastError ?? 'Not working' }));
  // Meta signs every webhook with the app secret; without one, inbound messages are silently rejected.
  if (!env.WHATSAPP_APP_SECRET) {
    for (const i of integrations.filter((x) => x.provider === 'whatsapp' && x.status === 'connected')) {
      let secret: string | undefined;
      try { secret = i.credentials ? decryptJson<{ appSecret?: string }>(i.credentials).appSecret : undefined; } catch { secret = undefined; }
      if (!secret) problems.push({ provider: i.provider, label: getProviderDef(i.provider)?.label ?? i.provider, account: i.accountKey, message: 'Incoming messages cannot be received: add the Meta app secret (Integrations → WhatsApp).' });
    }
  }
  return { steps, done: steps.filter((s) => s.done).length, total: steps.length, problems };
};

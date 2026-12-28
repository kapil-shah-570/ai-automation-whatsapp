import { z } from 'zod';
import type { ProviderDefinition } from '../../../integrations/provider-registry';
import { httpJson } from '../../../../common/utils/http';
import { FREE_MAIL_DOMAINS, senderConfig, senderFields } from '../shared/email-provider';

/** Resend: email sending service for your own verified domain. */
export const resendProvider: ProviderDefinition = {
  provider: 'resend', label: 'Resend', category: 'email', badge: 'Easy & scalable', multiAccount: true, accountKeyFrom: 'fromEmail',
  description: 'Modern email sending service. Simple setup, handles tens of thousands of emails a day, with delivery and bounce tracking.',
  credentialsSchema: z.object({ apiKey: z.string().startsWith('re_', 'Resend keys start with re_'), webhookSecret: z.string().optional() }),
  configSchema: senderConfig,
  fields: [
    { key: 'apiKey', label: 'API key', secret: true, required: true, placeholder: 're_…' },
    ...senderFields,
    { key: 'webhookSecret', label: 'Webhook signing secret (for delivery/bounce tracking)', secret: true, advanced: true, placeholder: 'whsec_…', hint: 'Add a webhook in Resend pointing to the URL shown on the Email templates page, then paste its secret' },
  ],
  steps: [
    { text: 'Create a free account at resend.com.', url: 'https://resend.com/signup' },
    { text: 'Add your domain and add the DNS records Resend shows you (your website/domain provider can help). Wait until it says "Verified".', url: 'https://resend.com/domains' },
    { text: 'Create an API key with "Sending access" and copy it (it starts with re_).', url: 'https://resend.com/api-keys' },
    { text: 'Paste the key here and use a "send from" address on your verified domain.' },
  ],
  requirements: ['A Resend API key', 'A verified domain in Resend'],
  docsUrl: 'https://resend.com/docs',
  test: async (c, cfg) => {
    const domain = String(cfg.fromEmail ?? '').split('@')[1]?.toLowerCase() ?? '';
    // Resend only sends from domains you own and verified; public mailbox domains are always refused.
    if (FREE_MAIL_DOMAINS.has(domain)) return { ok: false, message: `Resend cannot send from @${domain} addresses. Add your own domain at resend.com/domains, verify it, and send from an address like hello@yourbusiness.com. (Or use "Any email account" with your Gmail and an App password, up to about 500 a day.)` };
    const r = await httpJson('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${c.apiKey}` } });
    if (r.status === 401 && /restricted/i.test(JSON.stringify(r.data))) return { ok: true, message: 'Resend sending-only key accepted (domain could not be checked with this key)' };
    if (!r.ok) return { ok: false, message: `Resend: ${r.data?.message ?? r.status}` };
    if (domain === 'resend.dev') return { ok: true, message: 'Test mode: onboarding@resend.dev only delivers to your own Resend account email' };
    const domains = (r.data?.data ?? []) as { name?: string; status?: string }[];
    const match = domains.find((d) => d.name && (domain === d.name.toLowerCase() || domain.endsWith(`.${d.name.toLowerCase()}`)));
    if (!match) return { ok: false, message: `The domain ${domain} is not added in your Resend account. Add it at resend.com/domains and verify it first.` };
    if (match.status !== 'verified') return { ok: false, message: `The domain ${domain} is "${match.status}" in Resend. Finish adding the DNS records until it shows "Verified".` };
    return { ok: true, message: `Resend ready: ${domain} is verified` };
  },
};

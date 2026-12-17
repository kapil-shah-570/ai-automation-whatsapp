import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { waClient, WhatsAppApiError } from './whatsapp.client';
import { randomToken } from '../../common/utils/crypto';

export const registerWhatsAppProvider = () =>
  registerProvider({
    provider: 'whatsapp',
    label: 'WhatsApp Business',
    category: 'messaging',
    description: 'Your official WhatsApp Business number (Meta Cloud API): receive and answer messages, and send campaigns.',
    credentialsSchema: z.object({ accessToken: z.string().min(20, 'Access token is required'), appSecret: z.string().optional() }),
    configSchema: z.object({
      phoneNumberId: z.string().regex(/^\d+$/, 'Phone number ID must be numeric'),
      wabaId: z.string().regex(/^\d+$/, 'WhatsApp Business Account ID must be numeric'),
      verifyToken: z.string().min(16).default(() => randomToken(16)),
    }).passthrough(),
    fields: [
      { key: 'phoneNumberId', label: 'Phone number ID', required: true, placeholder: '1234567890123456', hint: 'Meta app → WhatsApp → API Setup (a long number, not your phone number)' },
      { key: 'wabaId', label: 'WhatsApp Business Account ID', required: true, placeholder: '1234567890123456', hint: 'Shown on the same API Setup page' },
      { key: 'accessToken', label: 'Permanent access token', secret: true, required: true, hint: 'Created for a System User in Business Settings (see step 4). Temporary 24-hour tokens stop working.' },
      { key: 'appSecret', label: 'App secret (for extra webhook security)', secret: true, advanced: true, hint: 'Meta app → App settings → Basic → App secret' },
    ],
    steps: [
      { text: 'Go to Meta for Developers → My Apps → Create app → type "Business".', url: 'https://developers.facebook.com/apps' },
      { text: 'In the app, add the "WhatsApp" product and add/verify your business phone number.' },
      { text: 'Open WhatsApp → API Setup and copy the "Phone number ID" and "WhatsApp Business Account ID".' },
      { text: 'Business Settings → Users → System users → Add (Admin) → Assign your app and WhatsApp account → Generate token with whatsapp_business_messaging and whatsapp_business_management, expiry "Never".', url: 'https://business.facebook.com/settings/system-users' },
      { text: 'Paste everything here and press "Save & test". Then open More tools → WhatsApp templates and copy the webhook URL into the app (WhatsApp → Configuration).' },
    ],
    requirements: [
      'A Meta Business account with a verified WhatsApp Business Account (WABA)',
      'A registered phone number in the WABA (Phone number ID)',
      'A System User permanent access token with whatsapp_business_messaging and whatsapp_business_management',
      'Webhook configured in the Meta app to the URL shown on the WhatsApp page, subscribed to "messages"',
    ],
    docsUrl: 'https://developers.facebook.com/docs/whatsapp/cloud-api/get-started',
    lookupKey: (c) => c.phoneNumberId as string,
    test: async (creds, cfg) => {
      try {
        const p = await waClient.getPhoneNumber(creds as never, cfg as never);
        return { ok: true, message: `Connected to ${p.verified_name} (${p.display_phone_number})`, details: { displayPhone: p.display_phone_number, verifiedName: p.verified_name, qualityRating: p.quality_rating, messagingLimitTier: p.messaging_limit_tier } };
      } catch (e) {
        const err = e as WhatsAppApiError;
        return { ok: false, message: `WhatsApp API error: ${err.message}${err.code !== undefined ? ` (code ${err.code})` : ''}` };
      }
    },
  });

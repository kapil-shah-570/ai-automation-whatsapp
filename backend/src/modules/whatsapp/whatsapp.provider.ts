import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { waClient, WhatsAppApiError } from './whatsapp.client';
import { randomToken } from '../../common/utils/crypto';
import { env } from '../../config/env';
import { tierLimit } from './wa-limits';
import { connectWebhookQuietly } from './webhook-setup';

const tierText = (tier: string) => { const n = tierLimit(tier); return n === null ? (tier === 'TIER_UNLIMITED' ? 'unlimited' : tier) : `${n.toLocaleString('en-US')} new people a day`; };

/** Incoming messages are signed by Meta with the app secret; without one, every webhook is rejected. */
const platformSecret = () => !!env.WHATSAPP_APP_SECRET;

export const registerWhatsAppProvider = () =>
  registerProvider({
    provider: 'whatsapp',
    label: 'WhatsApp Business',
    category: 'messaging',
    description: 'Your official WhatsApp Business number (Meta Cloud API): receive and answer messages, and send campaigns.',
    credentialsSchema: z.object({ accessToken: z.string().min(20, 'Access token is required'), appSecret: z.string().trim().optional() })
      .refine((c) => platformSecret() || !!c.appSecret, { path: ['appSecret'], message: 'needed to receive incoming messages (Meta app → App settings → Basic → App secret)' }),
    configSchema: z.object({
      phoneNumberId: z.string().regex(/^\d+$/, 'Phone number ID must be numeric'),
      wabaId: z.string().regex(/^\d+$/, 'WhatsApp Business Account ID must be numeric'),
      verifyToken: z.string().min(16).default(() => randomToken(16)),
      /** Sending limits (see wa-limits.ts): people per rolling 24 h (empty = Meta's tier) and bulk messages per second. */
      dailyLimit: z.union([z.coerce.number().int().min(0).max(10_000_000), z.literal('')]).optional(),
      sendRatePerSecond: z.union([z.coerce.number().min(1).max(1000), z.literal('')]).optional(),
    }).passthrough(),
    fields: [
      { key: 'phoneNumberId', label: 'Phone number ID', required: true, placeholder: '1234567890123456', hint: 'Meta app → WhatsApp → API Setup (a long number, not your phone number)' },
      { key: 'wabaId', label: 'WhatsApp Business Account ID', required: true, placeholder: '1234567890123456', hint: 'Shown on the same API Setup page' },
      { key: 'accessToken', label: 'Permanent access token', secret: true, required: true, hint: 'Created for a System User in Business Settings (see step 4). Temporary 24-hour tokens stop working.' },
      { key: 'appSecret', label: 'App secret', secret: true, required: !platformSecret(), hint: platformSecret() ? 'Optional here: your platform already has a Meta app secret configured. Fill it only if you use your own Meta app.' : 'Needed to receive messages: Meta app → App settings → Basic → App secret. Without it, incoming WhatsApp messages and delivery updates are rejected.' },
      { key: 'dailyLimit', label: 'New people per day (optional)', type: 'number', advanced: true, placeholder: 'Your Meta limit', hint: 'Campaign messages to people who have not written to you in 24 hours count toward Meta\'s daily messaging limit (1,000, 10,000, 100,000 or unlimited people). We follow your limit automatically and extra messages wait for the next day. Set a lower number here to send more slowly.' },
      { key: 'sendRatePerSecond', label: 'Campaign messages per second', type: 'number', advanced: true, placeholder: '20', hint: 'Meta allows about 80 per second per number. 20 keeps room for replies to customers. 5,000 messages take about 4 minutes at 20 per second.' },
    ],
    steps: [
      { text: 'Go to Meta for Developers → My Apps → Create app → type "Business".', url: 'https://developers.facebook.com/apps' },
      { text: 'In the app, add the "WhatsApp" product and add/verify your business phone number.' },
      { text: 'Open WhatsApp → API Setup and copy the "Phone number ID" and "WhatsApp Business Account ID".' },
      { text: 'App settings → Basic → press "Show" next to App secret and copy it (Meta signs incoming messages with it).' },
      { text: 'Business Settings → Users → System users → Add (Admin) → Assign your app and WhatsApp account → Generate token with whatsapp_business_messaging and whatsapp_business_management, expiry "Never".', url: 'https://business.facebook.com/settings/system-users' },
      { text: 'Paste everything here and press "Save & test". The webhook for incoming messages is set up in Meta for you; check it under Settings → WhatsApp Integration.' },
    ],
    requirements: [
      'A Meta Business account with a verified WhatsApp Business Account (WABA)',
      'A registered phone number in the WABA (Phone number ID)',
      'A System User permanent access token with whatsapp_business_messaging and whatsapp_business_management',
      'A public https:// address for this server (API_PUBLIC_URL), so Meta can deliver incoming messages',
    ],
    docsUrl: 'https://developers.facebook.com/docs/whatsapp/cloud-api/get-started',
    lookupKey: (c) => c.phoneNumberId as string,
    afterConnect: connectWebhookQuietly,
    test: async (creds, cfg) => {
      try {
        const p = await waClient.getPhoneNumber(creds as never, cfg as never);
        return { ok: true, message: `Connected to ${p.verified_name} (${p.display_phone_number})${p.messaging_limit_tier ? ` · messaging limit ${tierText(p.messaging_limit_tier)}` : ''}`, details: { displayPhone: p.display_phone_number, verifiedName: p.verified_name, qualityRating: p.quality_rating, messagingLimitTier: p.messaging_limit_tier } };
      } catch (e) {
        const err = e as WhatsAppApiError;
        return { ok: false, message: `WhatsApp API error: ${err.message}${err.code !== undefined ? ` (code ${err.code})` : ''}` };
      }
    },
  });

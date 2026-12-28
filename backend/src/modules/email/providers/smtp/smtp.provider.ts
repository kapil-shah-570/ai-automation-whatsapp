import { assertPublicHost } from '../../../../common/utils/safe-net';
import { mailAllowPrivateHosts } from '../../../../config/env';
import { z } from 'zod';
import type { ProviderDefinition } from '../../../integrations/provider-registry';
import { senderConfig, senderFields } from '../shared/email-provider';
import { SMTP_PRESETS } from '../shared/mail-hosts';
import { explainMailError } from '../shared/mail-errors';
import { smtpTransport } from './smtp.sender';

/** Send from any mailbox or service that has SMTP (Gmail, cPanel, Yahoo, Zoho, Hostinger, Brevo, SendGrid…). */
export const smtpProvider: ProviderDefinition = {
  provider: 'smtp', label: 'Any email account', category: 'email', badge: 'Easiest', multiAccount: true, accountKeyFrom: 'fromEmail',
  description: 'Send one email or thousands from the address you already have: Gmail, cPanel, Yahoo, Zoho, Hostinger, Brevo and any other email.',
  credentialsSchema: z.object({ username: z.string().optional(), password: z.string().optional() }),
  configSchema: senderConfig.extend({ host: z.string().min(1, 'Choose your email provider or enter the SMTP server'), port: z.coerce.number().int().default(587), secure: z.union([z.boolean(), z.enum(['true', 'false', ''])]).optional() }),
  fields: [
    senderFields[0]!,
    { key: 'password', label: 'Password', secret: true, required: true, hint: 'Gmail, Yahoo, iCloud and Zoho with 2-step login need an app password' },
    senderFields[1]!,
    { key: 'host', label: 'SMTP server', advanced: true, placeholder: 'smtp.yourprovider.com' },
    { key: 'port', label: 'Port', type: 'number', advanced: true, placeholder: '587', hint: 'Usually 465 or 587' },
    { key: 'username', label: 'Login (if different from the email address)', secret: true, advanced: true },
    { key: 'secure', label: 'Use SSL (normally on for port 465)', type: 'toggle', advanced: true },
    ...senderFields.slice(2),
  ],
  presets: SMTP_PRESETS,
  steps: [
    { text: 'Enter the email address you send from. The server settings are found automatically; you can also choose your provider.' },
    { text: 'Enter its password. cPanel: the same password as for webmail.' },
    { text: 'Gmail: turn on 2-Step Verification, then create an App password and use it here.', url: 'https://myaccount.google.com/apppasswords' },
    { text: 'Press "Save & test". We send nothing, we only check that the login works.' },
  ],
  requirements: ['The email address and its password (or app password)'],
  test: async (c, cfg) => { try { await assertPublicHost(String((cfg as { host?: string }).host ?? ''), mailAllowPrivateHosts); await smtpTransport(c, cfg).verify(); return { ok: true, message: `SMTP connection to ${cfg.host} verified` }; } catch (e) { return { ok: false, message: `SMTP: ${explainMailError(e, String(cfg.host), cfg.port)}` }; } },
};

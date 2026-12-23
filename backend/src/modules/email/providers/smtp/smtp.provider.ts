import { assertPublicHost } from '../../../../common/utils/safe-net';
import { mailAllowPrivateHosts } from '../../../../config/env';
import { z } from 'zod';
import type { ProviderDefinition } from '../../../integrations/provider-registry';
import { senderConfig, senderFields } from '../shared/email-provider';
import { smtpTransport } from './smtp.sender';

/** "Email (SMTP)": send from an existing mailbox (Gmail, Outlook, Zoho, Hostinger, Brevo, SendGrid…). */
export const smtpProvider: ProviderDefinition = {
  provider: 'smtp', label: 'Email (SMTP)', category: 'email', badge: 'Easiest', multiAccount: true, accountKeyFrom: 'fromEmail',
  description: 'Send from your existing mailbox: Gmail, Outlook, Zoho, Hostinger, Brevo, SendGrid and more. Good for up to a few thousand emails a day.',
  credentialsSchema: z.object({ username: z.string().optional(), password: z.string().optional() }),
  configSchema: senderConfig.extend({ host: z.string().min(1, 'Choose your email provider or enter the SMTP server'), port: z.coerce.number().int().default(587), secure: z.union([z.boolean(), z.enum(['true', 'false', ''])]).optional() }),
  fields: [
    senderFields[0]!,
    { key: 'password', label: 'Password', secret: true, required: true, hint: 'Gmail, Yahoo and Zoho with 2-step login need an app password (see steps)' },
    senderFields[1]!,
    { key: 'host', label: 'SMTP server', advanced: true, placeholder: 'smtp.yourprovider.com' },
    { key: 'port', label: 'Port', type: 'number', advanced: true, placeholder: '587', hint: 'Usually 465 or 587' },
    { key: 'username', label: 'Login (if different from the email address)', secret: true, advanced: true },
    { key: 'secure', label: 'Use SSL (normally on for port 465)', type: 'toggle', advanced: true },
    ...senderFields.slice(2),
  ],
  presets: [
    { key: 'gmail', label: 'Gmail / Google Workspace', values: { host: 'smtp.gmail.com', port: 465, secure: true }, note: 'Use an App password: turn on 2-Step Verification, then create one at myaccount.google.com/apppasswords. Limit: about 500/day (Gmail) or 2,000/day (Workspace).' },
    { key: 'outlook', label: 'Outlook / Microsoft 365', values: { host: 'smtp.office365.com', port: 587, secure: false }, note: 'Your Microsoft 365 admin must allow "Authenticated SMTP" for this mailbox. Microsoft is phasing out password sign-in for SMTP; if it fails, use Amazon SES or Resend.' },
    { key: 'zoho', label: 'Zoho Mail', values: { host: 'smtp.zoho.com', port: 465, secure: true } },
    { key: 'hostinger', label: 'Hostinger', values: { host: 'smtp.hostinger.com', port: 465, secure: true } },
    { key: 'titan', label: 'Titan (GoDaddy, Namecheap…)', values: { host: 'smtp.titan.email', port: 465, secure: true } },
    { key: 'brevo', label: 'Brevo (Sendinblue)', values: { host: 'smtp-relay.brevo.com', port: 587, secure: false }, ask: ['username'], note: 'Login = your SMTP login from Brevo → SMTP & API; Password = an SMTP key from the same page.' },
    { key: 'sendgrid', label: 'SendGrid', values: { host: 'smtp.sendgrid.net', port: 587, secure: false, username: 'apikey' }, note: 'Password = a SendGrid API key with "Mail Send" permission.' },
    { key: 'mailgun', label: 'Mailgun', values: { host: 'smtp.mailgun.org', port: 587, secure: false }, ask: ['username'], note: 'Login and password are the SMTP credentials of your Mailgun domain (Sending → Domain settings → SMTP).' },
    { key: 'other', label: 'Other provider', values: {}, ask: ['host', 'port', 'username'], note: 'Your email host can tell you the SMTP server and port (usually 465 or 587).' },
  ],
  steps: [
    { text: 'Choose your email provider above. The server settings fill in automatically.' },
    { text: 'Enter the email address you send from and its password.' },
    { text: 'Gmail: turn on 2-Step Verification, then create an App password and use it here.', url: 'https://myaccount.google.com/apppasswords' },
    { text: 'Press "Save & test". We send nothing, we only check that the login works.' },
  ],
  requirements: ['The email address and its password (or app password)'],
  test: async (c, cfg) => { try { await assertPublicHost(String((cfg as { host?: string }).host ?? ''), mailAllowPrivateHosts); await smtpTransport(c, cfg).verify(); return { ok: true, message: `SMTP connection to ${cfg.host} verified` }; } catch (e) { return { ok: false, message: `SMTP: ${(e as Error).message}` }; } },
};

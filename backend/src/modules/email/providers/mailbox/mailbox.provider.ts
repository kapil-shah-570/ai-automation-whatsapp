import { assertPublicHost } from '../../../../common/utils/safe-net';
import { mailAllowPrivateHosts } from '../../../../config/env';
import { ImapFlow } from 'imapflow';
import { logger } from '../../../../common/logger';
import { z } from 'zod';
import { registerProvider } from '../../../integrations/provider-registry';
import type { OutgoingEmail } from '../shared/email-provider';
import { sendViaSmtp, smtpSingle, type SmtpSettings } from '../smtp';

/**
 * Support mailbox: a real inbox (IMAP) that the platform reads for customer emails,
 * plus that same mailbox's SMTP server for sending replies in-thread from the same address.
 * Bulk campaigns never use this account (they use SMTP/Resend/SES/Gmail providers).
 */
type Creds = { username?: string; password: string };
export interface MailboxConfig {
  address: string; fromName?: string;
  imapHost: string; imapPort: number; imapSecure?: boolean | string;
  smtpHost: string; smtpPort: number; smtpSecure?: boolean | string;
}

const bool = (v: unknown, fallback: boolean) => (v === undefined || v === '' ? fallback : v === true || v === 'true');

export const imapClient = (raw: Creds, cfg: MailboxConfig) => {
  const c = { ...raw, username: raw.username || cfg.address };
  const client = new ImapFlow({
    host: cfg.imapHost, port: Number(cfg.imapPort ?? 993), secure: bool(cfg.imapSecure, Number(cfg.imapPort ?? 993) === 993),
    auth: { user: c.username, pass: c.password }, logger: false, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 60_000,
  });
  // ImapFlow reports a dropped or timed-out connection as an 'error' event. Without a listener Node treats it as
  // an uncaught exception and the whole API stops. The command in progress still fails and is handled by its caller.
  client.on('error', (err: Error & { code?: string }) => logger.warn({ host: cfg.imapHost, code: err.code, err: err.message }, 'Mailbox connection error'));
  return client;
};

const smtpSettingsOf = (c: Creds, cfg: MailboxConfig): SmtpSettings => ({
  host: cfg.smtpHost, port: Number(cfg.smtpPort ?? 465), secure: bool(cfg.smtpSecure, Number(cfg.smtpPort ?? 465) === 465),
  user: c.username || cfg.address, pass: c.password,
});
const smtpTransport = (c: Creds, cfg: MailboxConfig) => smtpSingle(smtpSettingsOf(c, cfg));

/** Sender used by deliverEmail for provider "mailbox" (pooled connection, same error handling as SMTP). */
export const mailboxSend = (c: Creds, cfg: MailboxConfig, m: OutgoingEmail) => sendViaSmtp('Mailbox SMTP', smtpSettingsOf(c, cfg), m);

export const registerMailboxProvider = () => registerProvider({
  provider: 'mailbox', label: 'Support inbox (receive emails)', category: 'inbox', multiAccount: true, accountKeyFrom: 'address',
  description: 'Connect the email address customers write to. New emails appear in the Inbox and the AI can answer them automatically from the same address.',
  credentialsSchema: z.object({ username: z.string().optional(), password: z.string().min(1, 'Password is required') }),
  configSchema: z.object({
    address: z.email().transform((e) => e.toLowerCase()), fromName: z.string().max(100).optional(),
    imapHost: z.string().min(1, 'Choose where the mailbox is hosted or enter the IMAP server'), imapPort: z.coerce.number().int().default(993), imapSecure: z.union([z.boolean(), z.enum(['true', 'false', ''])]).optional(),
    smtpHost: z.string().min(1, 'Enter the SMTP server'), smtpPort: z.coerce.number().int().default(465), smtpSecure: z.union([z.boolean(), z.enum(['true', 'false', ''])]).optional(),
  }).passthrough(),
  fields: [
    { key: 'address', label: 'Support email address', type: 'email', required: true, placeholder: 'support@yourbusiness.com' },
    { key: 'password', label: 'Password', secret: true, required: true, hint: 'Gmail and Yahoo need an app password (see steps)' },
    { key: 'fromName', label: 'Name shown on replies', placeholder: 'Your Business Support' },
    { key: 'username', label: 'Login (if different from the email address)', secret: true, advanced: true },
    { key: 'imapHost', label: 'Incoming server (IMAP)', advanced: true, placeholder: 'imap.yourprovider.com' },
    { key: 'imapPort', label: 'IMAP port', type: 'number', advanced: true, placeholder: '993' },
    { key: 'smtpHost', label: 'Outgoing server (SMTP)', advanced: true, placeholder: 'smtp.yourprovider.com' },
    { key: 'smtpPort', label: 'SMTP port', type: 'number', advanced: true, placeholder: '465' },
  ],
  presets: [
    { key: 'gmail', label: 'Gmail / Google Workspace', values: { imapHost: 'imap.gmail.com', imapPort: 993, smtpHost: 'smtp.gmail.com', smtpPort: 465 }, note: 'Turn on 2-Step Verification, then create an App password at myaccount.google.com/apppasswords and use it as the password.' },
    { key: 'zoho', label: 'Zoho Mail', values: { imapHost: 'imap.zoho.com', imapPort: 993, smtpHost: 'smtp.zoho.com', smtpPort: 465 }, note: 'Enable IMAP access in Zoho Mail settings. Use an app-specific password if 2-factor login is on.' },
    { key: 'hostinger', label: 'Hostinger', values: { imapHost: 'imap.hostinger.com', imapPort: 993, smtpHost: 'smtp.hostinger.com', smtpPort: 465 } },
    { key: 'titan', label: 'Titan (GoDaddy, Namecheap…)', values: { imapHost: 'imap.titan.email', imapPort: 993, smtpHost: 'smtp.titan.email', smtpPort: 465 } },
    { key: 'yahoo', label: 'Yahoo Mail', values: { imapHost: 'imap.mail.yahoo.com', imapPort: 993, smtpHost: 'smtp.mail.yahoo.com', smtpPort: 465 }, note: 'Create an app password in Yahoo Account Security.' },
    { key: 'other', label: 'Other (cPanel, own server…)', values: {}, ask: ['imapHost', 'smtpHost', 'username'], note: 'Your email host can tell you the IMAP and SMTP servers. Ports are usually 993 and 465.' },
  ],
  steps: [
    { text: 'Choose where this mailbox is hosted. The server settings fill in automatically.' },
    { text: 'Enter the support address and its password (Gmail/Yahoo: an app password).', url: 'https://myaccount.google.com/apppasswords' },
    { text: 'Press "Save & test". Only emails that arrive from now on are read; old emails are never answered.' },
    { text: 'Then turn on "Reply to emails" on the AI Auto-Reply page.' },
  ],
  requirements: ['The mailbox address and password (or app password)', 'Microsoft 365 / Outlook.com are not supported yet'],
  test: async (c, cfg) => {
    const mc = cfg as MailboxConfig;
    try { await assertPublicHost(mc.imapHost, mailAllowPrivateHosts); await assertPublicHost(mc.smtpHost, mailAllowPrivateHosts); } catch (e) { return { ok: false, message: (e as Error).message }; }
    const client = imapClient(c as Creds, mc);
    try {
      await client.connect();
      const status = await client.status('INBOX', { messages: true });
      await client.logout();
      await smtpTransport(c as Creds, cfg as MailboxConfig).verify();
      return { ok: true, message: `Mailbox connected: reading INBOX (${status ? status.messages ?? 0 : 0} messages) and replies via ${cfg.smtpHost} verified` };
    } catch (e) {
      client.close();
      const err = e as { authenticationFailed?: boolean; responseText?: string; message: string };
      return { ok: false, message: err.authenticationFailed ? `Login failed: ${err.responseText ?? 'check the username and (app) password'}` : `Mailbox: ${err.responseText ?? err.message}` };
    }
  },
});

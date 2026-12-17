import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer';
import { z } from 'zod';
import { registerProvider, type ProviderDefinition, type ProviderField } from '../integrations/provider-registry';
import { httpJson } from '../../common/utils/http';
import { signAws } from './sigv4';

/** Public mailbox providers: bulk email services (Resend, SES) cannot send from these. */
const FREE_MAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'aol.com', 'proton.me', 'protonmail.com', 'yandex.com', 'gmx.com', 'zoho.com', 'mail.com']);

export interface OutgoingEmail { from: string; to: string; subject: string; html: string; text?: string; replyTo?: string; headers?: Record<string, string> }
export class EmailProviderError extends Error {
  constructor(message: string, public retryable: boolean, public authError = false) { super(message); }
}
type Creds = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Sender = (creds: Creds, config: Creds, mail: OutgoingEmail) => Promise<{ providerMessageId?: string }>;

const senderConfig = z.object({
  fromEmail: z.email(), fromName: z.string().max(100).optional(), replyTo: z.email().optional().or(z.literal('')),
  /** Inbox placement: max sends per day (0/empty = no limit), warm-up ramp for new domains, DKIM selector for the DNS check. */
  dailyLimit: z.union([z.coerce.number().int().min(0).max(5_000_000), z.literal('')]).optional(),
  warmup: z.union([z.boolean(), z.enum(['true', 'false', ''])]).optional(),
  warmupStartedAt: z.string().optional(),
  dkimSelector: z.string().max(63).regex(/^[a-zA-Z0-9._-]*$/, 'Letters, numbers, dots and dashes only').optional(),
}).passthrough();
const senderFields: ProviderField[] = [
  { key: 'fromEmail', label: 'Send from (email address)', type: 'email', required: true, placeholder: 'hello@yourbusiness.com', hint: 'Must be an address or domain you verified with this provider' },
  { key: 'fromName', label: 'Sender name', placeholder: 'Your Business' },
  { key: 'replyTo', label: 'Replies go to (optional)', type: 'email', advanced: true, hint: 'Leave empty to receive replies at the "send from" address' },
  { key: 'warmup', label: 'Warm up this address (new domain or new sender)', type: 'toggle', advanced: true, hint: 'Starts at 50 emails a day and grows daily to 50,000 over about 3 weeks. Extra emails wait for the next day automatically. Recommended for the first month.' },
  { key: 'dailyLimit', label: 'Daily sending limit', type: 'number', advanced: true, placeholder: 'No limit', hint: 'Bulk emails above this number wait until tomorrow. Replies to customers are never held back.' },
  { key: 'dkimSelector', label: 'DKIM selector (for the inbox check)', advanced: true, placeholder: 'e.g. google, s1, resend', hint: 'Only needed if the inbox check cannot find your DKIM key' },
];
const SES_REGIONS = ['us-east-1', 'us-east-2', 'us-west-2', 'ca-central-1', 'sa-east-1', 'eu-west-1', 'eu-west-2', 'eu-central-1', 'eu-north-1', 'ap-south-1', 'ap-southeast-1', 'ap-southeast-2', 'ap-northeast-1']
  .map((r) => ({ value: r, label: r }));

export const buildRaw = (m: OutgoingEmail) =>
  new Promise<Buffer>((resolve, reject) => new MailComposer({ from: m.from, to: m.to, subject: m.subject, html: m.html, text: m.text, replyTo: m.replyTo, headers: m.headers }).compile().build((err, msg) => (err ? reject(err) : resolve(msg))));

const statusError = (provider: string, status: number, msg: string) => new EmailProviderError(`${provider}: ${msg}`, status >= 500 || status === 429, status === 401 || status === 403);

// ---- SMTP ----
/** Login defaults to the sender address; SSL defaults to on for port 465 (the usual setups). */
const smtpTransport = (c: Creds, cfg: Creds) => {
  const port = Number(cfg.port ?? 587);
  const secure = cfg.secure === undefined || cfg.secure === '' ? port === 465 : cfg.secure === true || cfg.secure === 'true';
  const user = c.username || cfg.fromEmail;
  return nodemailer.createTransport({ host: cfg.host, port, secure, auth: c.password ? { user, pass: c.password } : undefined, connectionTimeout: 15000 });
};
const smtpSend: Sender = async (c, cfg, m) => {
  try {
    const info = await smtpTransport(c, cfg).sendMail({ from: m.from, to: m.to, subject: m.subject, html: m.html, text: m.text, replyTo: m.replyTo, headers: m.headers });
    return { providerMessageId: info.messageId };
  } catch (e) {
    const err = e as { responseCode?: number; message: string; code?: string };
    const code = err.responseCode ?? 0;
    // SMTP 4xx = transient, 5xx = permanent; no code = network failure (retry).
    const retryable = code === 0 ? ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS'].includes(err.code ?? '') : code >= 400 && code < 500;
    throw new EmailProviderError(`SMTP: ${err.message}`, retryable, code === 535);
  }
};

// ---- Resend ----
const resendSend: Sender = async (c, _cfg, m) => {
  const r = await httpJson('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${c.apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: m.from, to: [m.to], subject: m.subject, html: m.html, text: m.text, reply_to: m.replyTo || undefined, headers: m.headers }) });
  if (!r.ok) throw statusError('Resend', r.status, r.data?.message ?? `HTTP ${r.status}`);
  return { providerMessageId: r.data.id };
};

// ---- Amazon SES (v2 API, raw MIME) ----
const sesSend: Sender = async (c, cfg, m) => {
  const raw = await buildRaw(m);
  const url = `https://email.${cfg.region}.amazonaws.com/v2/email/outbound-emails`;
  const body = JSON.stringify({ Content: { Raw: { Data: raw.toString('base64') } }, ...(cfg.configurationSet ? { ConfigurationSetName: cfg.configurationSet } : {}) });
  const headers = signAws({ method: 'POST', url, region: cfg.region, service: 'ses', accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, body, headers: { 'content-type': 'application/json' } });
  const r = await httpJson(url, { method: 'POST', headers, body });
  if (!r.ok) throw statusError('SES', r.status, r.data?.message ?? r.data?.Message ?? `HTTP ${r.status}`);
  return { providerMessageId: r.data.MessageId };
};

// ---- Gmail API (OAuth2 refresh token) ----
export const gmailAccessToken = async (c: Creds) => {
  const r = await httpJson('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: 'refresh_token' }).toString() });
  if (!r.ok) throw new EmailProviderError(`Gmail OAuth: ${r.data?.error_description ?? r.data?.error ?? r.status}`, r.status >= 500, true);
  return r.data.access_token as string;
};
const gmailSend: Sender = async (c, _cfg, m) => {
  const token = await gmailAccessToken(c);
  const raw = (await buildRaw(m)).toString('base64url');
  const r = await httpJson('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw }) });
  if (!r.ok) throw statusError('Gmail', r.status, r.data?.error?.message ?? `HTTP ${r.status}`);
  return { providerMessageId: r.data.id };
};

export const EMAIL_SENDERS: Record<string, Sender> = { smtp: smtpSend, resend: resendSend, ses: sesSend, gmail: gmailSend };
export const EMAIL_PROVIDERS = Object.keys(EMAIL_SENDERS) as ('smtp' | 'resend' | 'ses' | 'gmail')[];

const defs: ProviderDefinition[] = [
  {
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
    test: async (c, cfg) => { try { await smtpTransport(c, cfg).verify(); return { ok: true, message: `SMTP connection to ${cfg.host} verified` }; } catch (e) { return { ok: false, message: `SMTP: ${(e as Error).message}` }; } },
  },
  {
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
      if (FREE_MAIL_DOMAINS.has(domain)) return { ok: false, message: `Resend cannot send from @${domain} addresses. Add your own domain at resend.com/domains, verify it, and send from an address like hello@yourbusiness.com. (Or use "Email (SMTP)" with your Gmail and an App password, up to about 500 a day.)` };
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
  },
  {
    provider: 'ses', label: 'Amazon SES', category: 'email', badge: 'Best for 50,000+/day', multiAccount: true, accountKeyFrom: 'fromEmail',
    description: 'Lowest cost for large volumes (about $0.10 per 1,000 emails). Takes a little longer to set up.',
    credentialsSchema: z.object({ accessKeyId: z.string().min(16), secretAccessKey: z.string().min(20) }),
    configSchema: senderConfig.extend({ region: z.string().regex(/^[a-z]{2}-[a-z]+-\d$/, 'e.g. us-east-1'), configurationSet: z.string().optional() }),
    fields: [
      { key: 'accessKeyId', label: 'Access key ID', secret: true, required: true, placeholder: 'AKIA…' },
      { key: 'secretAccessKey', label: 'Secret access key', secret: true, required: true },
      { key: 'region', label: 'Region (where you set up SES)', type: 'select', required: true, options: SES_REGIONS },
      ...senderFields,
      { key: 'configurationSet', label: 'Configuration set (for delivery/bounce tracking)', advanced: true },
    ],
    steps: [
      { text: 'Open Amazon SES in the AWS console and pick a region (remember it).', url: 'https://console.aws.amazon.com/ses/home' },
      { text: 'Identities → Create identity → Domain. Add the DNS records shown until the domain is "Verified".' },
      { text: 'Account dashboard → "Request production access" so you can email everyone (new accounts start in a test sandbox).' },
      { text: 'IAM → Users → Create user → attach "AmazonSESFullAccess" → Security credentials → Create access key. Copy both keys.', url: 'https://console.aws.amazon.com/iam/home#/users' },
    ],
    requirements: ['AWS access key with SES permission', 'A verified domain in SES', 'Production access for sending to everyone'],
    docsUrl: 'https://docs.aws.amazon.com/ses/latest/dg/send-email-api.html',
    test: async (c, cfg) => {
      const url = `https://email.${cfg.region}.amazonaws.com/v2/email/account`;
      const r = await httpJson(url, { headers: signAws({ method: 'GET', url, region: cfg.region, service: 'ses', accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey }) });
      return r.ok ? { ok: true, message: `SES account OK (production access: ${r.data?.ProductionAccessEnabled ? 'yes' : 'no, sandbox'})`, details: { sendQuota: r.data?.SendQuota } } : { ok: false, message: `SES: ${r.data?.message ?? r.status}` };
    },
  },
  {
    provider: 'gmail', label: 'Gmail API (for developers)', category: 'email', multiAccount: true, accountKeyFrom: 'fromEmail',
    description: 'Send through Google using OAuth. Most people should use "Email (SMTP)" with the Gmail option instead.',
    credentialsSchema: z.object({ clientId: z.string().min(10), clientSecret: z.string().min(10), refreshToken: z.string().min(10) }),
    configSchema: senderConfig,
    fields: [
      { key: 'clientId', label: 'OAuth client ID', secret: true, required: true },
      { key: 'clientSecret', label: 'OAuth client secret', secret: true, required: true },
      { key: 'refreshToken', label: 'Refresh token', secret: true, required: true, hint: 'Scope: https://www.googleapis.com/auth/gmail.send' },
      ...senderFields,
    ],
    steps: [
      { text: 'Google Cloud console → create a project → enable the Gmail API.', url: 'https://console.cloud.google.com/apis/library/gmail.googleapis.com' },
      { text: 'Credentials → Create OAuth client ID (Web application) and add https://developers.google.com/oauthplayground as a redirect URI.' },
      { text: 'In OAuth Playground use your own client, authorize the gmail.send scope and exchange for a refresh token.', url: 'https://developers.google.com/oauthplayground' },
    ],
    requirements: ['Google Cloud OAuth client and refresh token with gmail.send scope'],
    docsUrl: 'https://developers.google.com/gmail/api/guides/sending',
    test: async (c) => { try { const t = await gmailAccessToken(c); const r = await httpJson('https://gmail.googleapis.com/gmail/v1/users/me/profile', { headers: { Authorization: `Bearer ${t}` } }); return r.ok ? { ok: true, message: `Authorized as ${r.data.emailAddress}` } : { ok: false, message: `Gmail: ${r.data?.error?.message ?? r.status}` }; } catch (e) { return { ok: false, message: (e as Error).message }; } },
  },
];
export const registerEmailProviders = () => defs.forEach(registerProvider);

import type { ProviderPreset } from '../../../integrations/provider-registry';

/**
 * Every mail service the app knows, in one list: used by the "send" form, the "receive" form and the automatic lookup
 * from an email address. Ports: 465 and 993 are encrypted from the start, 587 switches to encryption (STARTTLS).
 */
interface MailHost {
  key: string; label: string; group: 'mailbox' | 'service';
  smtp: ProviderPreset; imap?: ProviderPreset;
  /** Addresses at these domains always belong to this service. */
  domains?: string[];
  /** A business domain whose incoming mail (MX) goes here uses this service. */
  mx?: RegExp;
}
interface HostInput {
  smtp: [string, number]; imap?: string; values?: ProviderPreset['values']; ask?: string[];
  note?: string; smtpNote?: string; imapNote?: string; domains?: string[]; mx?: RegExp;
}

const host = (key: string, label: string, group: MailHost['group'], o: HostInput): MailHost => ({
  key, label, group, domains: o.domains, mx: o.mx,
  smtp: { key, label, group, values: { host: o.smtp[0], port: o.smtp[1], secure: o.smtp[1] === 465, ...o.values }, ask: o.ask, note: o.smtpNote ?? o.note },
  ...(o.imap ? { imap: { key, label, group, values: { imapHost: o.imap, imapPort: 993, smtpHost: o.smtp[0], smtpPort: o.smtp[1] }, note: o.imapNote ?? o.note } } : {}),
});

const APP_PASSWORD = (where: string) => `Use an app password, not your normal password. Create one in ${where}.`;
/** A cautious start for shared hosting; many hosts allow 100 to 500 emails an hour. */
export const CPANEL_HOURLY_LIMIT = 200;

const MAIL_HOSTS: MailHost[] = [
  host('gmail', 'Gmail / Google Workspace', 'mailbox', {
    smtp: ['smtp.gmail.com', 465], imap: 'imap.gmail.com', domains: ['gmail.com', 'googlemail.com'], mx: /(google|googlemail)\.com$/,
    smtpNote: 'Use an App password: turn on 2-Step Verification, then create one at myaccount.google.com/apppasswords. Limit: about 500/day (Gmail) or 2,000/day (Workspace).',
    imapNote: 'Turn on 2-Step Verification, then create an App password at myaccount.google.com/apppasswords and use it as the password.',
  }),
  {
    key: 'cpanel', label: 'cPanel / webmail (your own domain)', group: 'mailbox',
    smtp: {
      key: 'cpanel', label: 'cPanel / webmail (your own domain)', group: 'mailbox', values: { port: 465, secure: true, hourlyLimit: CPANEL_HOURLY_LIMIT }, ask: ['host', 'hourlyLimit'],
      note: 'Use the full email address and the password you use for webmail. Server: usually mail.yourdomain.com (cPanel → Email Accounts → Connect Devices shows it). Web hosts limit emails per hour: ask yours, and enter that number.',
    },
    imap: {
      key: 'cpanel', label: 'cPanel / webmail (your own domain)', group: 'mailbox', values: { imapPort: 993, smtpPort: 465 }, ask: ['imapHost', 'smtpHost'],
      note: 'Use the full email address and the password you use for webmail. Both servers are usually mail.yourdomain.com (cPanel → Email Accounts → Connect Devices shows them).',
    },
  },
  {
    key: 'outlook', label: 'Microsoft 365 (password)', group: 'mailbox', mx: /(outlook\.com|office365\.us|mx\.microsoft)$/,
    smtp: { key: 'outlook', label: 'Microsoft 365 (password)', group: 'mailbox', values: { host: 'smtp.office365.com', port: 587, secure: false }, note: 'Microsoft is switching off password sign-in for sending. It works only if your admin allows "Authenticated SMTP". The "Microsoft 365" connection on the Connections page keeps working.' },
  },
  host('yahoo', 'Yahoo Mail', 'mailbox', { smtp: ['smtp.mail.yahoo.com', 465], imap: 'imap.mail.yahoo.com', domains: ['yahoo.com', 'yahoo.co.in', 'yahoo.co.uk', 'yahoo.in', 'ymail.com', 'rocketmail.com'], mx: /yahoodns\.net$/, note: APP_PASSWORD('Yahoo Account → Security') }),
  host('icloud', 'Apple iCloud Mail', 'mailbox', { smtp: ['smtp.mail.me.com', 587], imap: 'imap.mail.me.com', domains: ['icloud.com', 'me.com', 'mac.com'], mx: /mail\.icloud\.com$/, note: APP_PASSWORD('account.apple.com → Sign-In and Security → App-Specific Passwords') }),
  host('zoho_pro', 'Zoho Mail (own domain)', 'mailbox', { smtp: ['smtppro.zoho.com', 465], imap: 'imappro.zoho.com', mx: /zoho\.com$/, note: 'Use an app-specific password if 2-step login is on. Turn on IMAP in Zoho Mail settings to receive.' }),
  host('zoho', 'Zoho Mail (personal)', 'mailbox', { smtp: ['smtp.zoho.com', 465], imap: 'imap.zoho.com', domains: ['zohomail.com', 'zoho.com'], note: 'Use an app-specific password if 2-step login is on. Turn on IMAP in Zoho Mail settings to receive.' }),
  host('zoho_in', 'Zoho Mail India', 'mailbox', { smtp: ['smtppro.zoho.in', 465], imap: 'imappro.zoho.in', mx: /zoho\.in$/, note: 'For Zoho accounts created in India. Use an app-specific password if 2-step login is on.' }),
  host('zoho_eu', 'Zoho Mail Europe', 'mailbox', { smtp: ['smtppro.zoho.eu', 465], imap: 'imappro.zoho.eu', mx: /zoho\.eu$/, note: 'For Zoho accounts created in Europe. Use an app-specific password if 2-step login is on.' }),
  host('hostinger', 'Hostinger', 'mailbox', { smtp: ['smtp.hostinger.com', 465], imap: 'imap.hostinger.com', mx: /hostinger\.com$/ }),
  host('titan', 'Titan', 'mailbox', { smtp: ['smtp.titan.email', 465], imap: 'imap.titan.email', mx: /titan\.email$/, note: 'In Titan settings, turn on access for other email apps.' }),
  host('godaddy', 'GoDaddy Workspace', 'mailbox', { smtp: ['smtpout.secureserver.net', 465], imap: 'imap.secureserver.net', mx: /secureserver\.net$/, note: 'For GoDaddy Workspace email. If GoDaddy gave you Microsoft 365, use the "Microsoft 365" connection.' }),
  host('namecheap', 'Namecheap Private Email', 'mailbox', { smtp: ['mail.privateemail.com', 465], imap: 'mail.privateemail.com', mx: /privateemail\.com$/ }),
  host('ionos', 'IONOS (1&1)', 'mailbox', { smtp: ['smtp.ionos.com', 465], imap: 'imap.ionos.com', mx: /ionos\.com$/ }),
  host('ovh', 'OVH', 'mailbox', { smtp: ['ssl0.ovh.net', 465], imap: 'ssl0.ovh.net', mx: /mail\.ovh\.net$/ }),
  host('rackspace', 'Rackspace Email', 'mailbox', { smtp: ['secure.emailsrvr.com', 465], imap: 'secure.emailsrvr.com', mx: /emailsrvr\.com$/ }),
  host('fastmail', 'Fastmail', 'mailbox', { smtp: ['smtp.fastmail.com', 465], imap: 'imap.fastmail.com', domains: ['fastmail.com', 'fastmail.fm'], mx: /messagingengine\.com$/, note: APP_PASSWORD('Fastmail → Settings → Privacy & Security') }),
  host('aol', 'AOL Mail', 'mailbox', { smtp: ['smtp.aol.com', 465], imap: 'imap.aol.com', domains: ['aol.com'], note: APP_PASSWORD('AOL Account → Security') }),
  host('gmx', 'GMX', 'mailbox', { smtp: ['mail.gmx.com', 587], imap: 'imap.gmx.com', domains: ['gmx.com'], note: 'First allow POP3/IMAP access in your GMX settings.' }),
  host('mailcom', 'Mail.com', 'mailbox', { smtp: ['smtp.mail.com', 587], imap: 'imap.mail.com', domains: ['mail.com'], note: 'First allow POP3/IMAP access in your Mail.com settings.' }),
  host('yandex', 'Yandex Mail', 'mailbox', { smtp: ['smtp.yandex.com', 465], imap: 'imap.yandex.com', domains: ['yandex.com', 'yandex.ru', 'ya.ru'], mx: /yandex\.(net|ru)$/, note: APP_PASSWORD('Yandex ID → Security') }),
  host('proton', 'Proton Mail (business)', 'mailbox', { smtp: ['smtp.protonmail.ch', 587], mx: /protonmail\.ch$/, note: 'Needs a paid Proton plan with your own domain. Password = an SMTP token from Settings → IMAP/SMTP → SMTP tokens.' }),
  host('brevo', 'Brevo (Sendinblue)', 'service', { smtp: ['smtp-relay.brevo.com', 587], ask: ['username'], note: 'Login = your SMTP login from Brevo → SMTP & API; Password = an SMTP key from the same page.' }),
  host('sendgrid', 'SendGrid', 'service', { smtp: ['smtp.sendgrid.net', 587], values: { username: 'apikey' }, note: 'Password = a SendGrid API key with "Mail Send" permission.' }),
  host('mailgun', 'Mailgun', 'service', { smtp: ['smtp.mailgun.org', 587], ask: ['username'], note: 'Login and password are the SMTP credentials of your Mailgun domain (Sending → Domain settings → SMTP).' }),
  host('mailjet', 'Mailjet', 'service', { smtp: ['in-v3.mailjet.com', 587], ask: ['username'], note: 'Login = your Mailjet API key; Password = the secret key.' }),
  host('smtp2go', 'SMTP2GO', 'service', { smtp: ['mail.smtp2go.com', 587], ask: ['username'], note: 'Login and password are an SMTP user from SMTP2GO → Sending → SMTP Users.' }),
  host('elasticemail', 'Elastic Email', 'service', { smtp: ['smtp.elasticemail.com', 587], ask: ['username'], note: 'Login and password are SMTP credentials from Elastic Email → Settings.' }),
  host('sparkpost', 'SparkPost', 'service', { smtp: ['smtp.sparkpostmail.com', 587], values: { username: 'SMTP_Injection' }, note: 'Password = a SparkPost API key with "Send via SMTP" permission.' }),
  host('mailersend', 'MailerSend', 'service', { smtp: ['smtp.mailersend.net', 587], ask: ['username'], note: 'Login and password are an SMTP user from your MailerSend domain page.' }),
];

export const SMTP_PRESETS: ProviderPreset[] = [
  ...MAIL_HOSTS.map((h) => h.smtp),
  { key: 'other', label: 'Any other email', group: 'mailbox', values: {}, ask: ['host', 'port', 'username'], note: 'Works with every email service that has SMTP. Your email host can tell you the server and port (usually 465 or 587).' },
];
export const IMAP_PRESETS: ProviderPreset[] = [
  ...MAIL_HOSTS.flatMap((h) => (h.imap ? [h.imap] : [])),
  { key: 'other', label: 'Any other email', group: 'mailbox', values: {}, ask: ['imapHost', 'imapPort', 'smtpHost', 'smtpPort', 'username'], note: 'Works with every mailbox that has IMAP. Your email host can tell you the servers. Ports are usually 993 and 465.' },
];

export const hostByDomain = (domain: string) => MAIL_HOSTS.find((h) => h.domains?.includes(domain));
export const hostByMx = (mx: string[]) => {
  const names = mx.map((m) => m.toLowerCase().replace(/\.$/, ''));
  return MAIL_HOSTS.find((h) => h.mx && names.some((n) => h.mx!.test(n)));
};

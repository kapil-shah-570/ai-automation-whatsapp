import type { DocSection } from '@/components/marketing';
import { mailto, SITE } from '@/config/site';

export const EMAIL_POLICY: DocSection[] = [
  { id: 'permission', title: 'Permission-based email marketing', body: [
    'Send marketing email only to people who agreed to get it from your business. Keep a record of when and how they agreed. AutomateAI records email consent for each contact and uses it when a marketing campaign is sent.',
  ] },
  { id: 'sender', title: 'Sender verification', body: [
    'Send only from addresses and domains you own or may use. AutomateAI tests the connection when you save it. Your email provider may also ask you to verify your domain.',
  ] },
  { id: 'smtp', title: 'SMTP integration', body: [
    'You can connect a mailbox from your hosting company or another mail server with its address and password. The login is checked when you save it, and the password is stored encrypted. Your provider’s own sending limits apply.',
  ] },
  { id: 'gmail', title: 'Gmail OAuth integration', body: [
    'Gmail can be connected with Google authorization, using permission to send only. It can also be connected with an app password. Our use of Google data follows the Limited Use rules explained in the [Privacy Policy](/privacy-policy#google). Gmail suits small volumes; use a sending service for large campaigns.',
  ] },
  { id: 'resend', title: 'Resend integration', body: [
    'Resend and Amazon SES are services made for larger volumes. You connect them with your own account and a verified domain. With their event reports switched on, AutomateAI also receives deliveries, bounces and complaints.',
  ] },
  { id: 'authentication', title: 'SPF, DKIM and DMARC', body: [
    'These DNS records show mailbox providers that an email really comes from your domain:',
    { list: ['**SPF** lists the servers that may send for your domain.', '**DKIM** adds a signature that proves the message was not changed.', '**DMARC** tells providers what to do when those checks fail.'] },
    'Set up all three before a campaign. AutomateAI checks them and explains what is missing. Your domain or hosting provider can help you add them.',
  ] },
  { id: 'bounces', title: 'Bounce management', body: [
    'An address that permanently rejects email is put on your suppression list and is not emailed again. AutomateAI pauses a campaign when more than 5% of its emails bounce, once enough have been sent to judge.',
  ] },
  { id: 'complaints', title: 'Complaint management', body: [
    'When your provider reports that someone marked an email as spam, that address is suppressed. A campaign is paused when complaints pass 0.3%. Find out why before you continue: usually the list or the frequency is the problem.',
  ] },
  { id: 'unsubscribe', title: 'Unsubscribe functionality', body: [
    'Marketing email includes an unsubscribe link, and supports the unsubscribe button that many mail apps show. It works without signing in, and the choice is applied automatically. Do not remove, hide or delay it.',
  ] },
  { id: 'limits', title: 'Sending limits', body: [
    'AutomateAI uses daily limits and a gradual warm-up for new senders, because sudden large volumes look like spam. Do not use several accounts to get around them.',
  ] },
  { id: 'suppression', title: 'Suppression lists', body: [
    'Each organization has a list of addresses that must not be emailed because they unsubscribed, bounced or complained. It is checked before every send. Do not import these people again to get around it.',
  ] },
  { id: 'prohibited', title: 'Prohibited email practices', body: [
    { list: ['Bought, rented, scraped or guessed addresses.', 'False sender names, misleading subjects or hidden identity.', 'Phishing, malware or requests for passwords and codes.', 'Marketing without a way to unsubscribe.', 'Writing again to people who unsubscribed.'] },
  ] },
  { id: 'responsible', title: 'Responsible campaign management', body: [
    { list: ['Send a test to yourself first.', 'Start with the people who know you best, in small groups.', 'Use AutomateAI’s address and spam checks and fix what they find.', 'Include your business name and contact details.', 'Watch bounces, complaints and unsubscribes, and remove people who no longer respond.'] },
    `Questions: [${SITE.contact.email}](${mailto('AutomateAI email policy', SITE.contact.email)}).`,
  ] },
];

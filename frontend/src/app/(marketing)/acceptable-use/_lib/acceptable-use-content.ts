import type { DocSection } from '@/components/marketing';
import { mailto, SITE } from '@/config/site';

export const ACCEPTABLE_USE: DocSection[] = [
  { id: 'responsible-use', title: 'Responsible platform usage', body: [
    'This policy applies to everyone who uses AutomateAI. Use it for honest business communication, treat the people you message with respect, and follow the law and the rules of the services you connect. It is part of our [Terms and Conditions](/terms).',
  ] },
  { id: 'anti-spam', title: 'Anti-spam requirements', body: [
    { list: [
      'Do not send bulk messages that people did not ask for.',
      'Do not use bought, rented, shared or scraped lists.',
      'Say who you are in every message, and do not use misleading subjects or sender names.',
      'Do not spread sending over several accounts or numbers to avoid limits.',
    ] },
  ] },
  { id: 'consent', title: 'Customer consent', body: [
    'Before sending marketing, get clear permission from each person for that channel. Record it correctly in AutomateAI: never mark a contact as opted in when they did not agree. Act on opt-outs at once, including those you receive by phone or in person.',
  ] },
  { id: 'unauthorized-messaging', title: 'Unauthorized messaging restrictions', body: [
    'Use only phone numbers, email addresses and accounts that belong to you or that you are allowed to use. Unofficial WhatsApp tools and modified apps are not allowed with AutomateAI. Do not message people who opted out or asked you to stop.',
  ] },
  { id: 'fraud', title: 'Fraud and impersonation', body: [
    'Do not pretend to be another person, company, bank or public body. Phishing, scams, fake offers, fake reviews, malware and requests for passwords, one-time codes or card details are forbidden.',
  ] },
  { id: 'harassment', title: 'Harassment and harmful content', body: [
    'Do not send threats, hate, sexual content that was not asked for, or anything that exploits or endangers children. Do not message someone repeatedly to pressure or intimidate them. Do not promote goods or services that are illegal or that WhatsApp, Meta or your email provider forbids.',
  ] },
  { id: 'data-collection', title: 'Unauthorized data collection', body: [
    'Do not collect or upload personal data without a lawful reason. Do not add passwords, card numbers, government ID numbers or health records to contacts, documents or trained answers unless the law allows it and it is truly needed.',
  ] },
  { id: 'leads', title: 'Responsible lead generation', body: [
    { list: [
      'Use Lead Finder to research businesses, not private people.',
      'Check the contact rules of the country the business is in before you write or call.',
      'Keep first contact relevant, personal and low in volume. Do not add leads to marketing campaigns without their consent.',
      'Remove a business that asks not to be contacted.',
    ] },
  ] },
  { id: 'api-abuse', title: 'API abuse prevention', body: [
    'Do not overload the service, get around rate limits, look for weaknesses without permission, copy data automatically, or try to reach another organization’s data. Security researchers should follow the [disclosure rules](/security#disclosure).',
  ] },
  { id: 'enforcement', title: 'Platform enforcement', body: [
    'AutomateAI checks consent, opt-outs and limits before sending, and can pause campaigns that cause too many bounces, complaints or failures. If this policy is broken, we may pause sending, suspend or close the account, and report serious cases to the provider concerned or the authorities.',
  ] },
  { id: 'reporting', title: 'Reporting abuse', body: [
    `If you received unwanted or suspicious messages sent with AutomateAI, email [${SITE.privacyEmail}](${mailto('AutomateAI abuse report')}). Please include the sender’s number or address, the date, and a screenshot. You can also reply STOP on WhatsApp, or use the unsubscribe link in an email.`,
  ] },
];

import type { DocSection } from '@/components/marketing';
import { mailto, SITE } from '@/config/site';

/** To be confirmed by the business owner before relying on it: legal name and address, governing law, liability wording. */
export const TERMS: DocSection[] = [
  { id: 'acceptance', title: 'Acceptance of terms', body: [
    'These terms are an agreement between you and the operator of AutomateAI (“AutomateAI”, “we”, “us”). By creating an account or using the service, you accept them, together with the [Privacy Policy](/privacy-policy) and the [Acceptable Use Policy](/acceptable-use). If you use AutomateAI for an organization, you confirm that you may accept these terms for it. If you do not agree, please do not use the service.',
  ] },
  { id: 'services', title: 'Description of services', body: [
    'AutomateAI is business software for customer messaging. It includes a shared inbox, WhatsApp and email campaigns, AI-assisted replies, a knowledge base, contacts, Lead Finder, social media publishing, workflows and reports. Features may change as the product develops.',
  ] },
  { id: 'registration', title: 'Account registration', body: [
    'You need an account to use the app. Give correct information and keep it up to date. You confirm your email address when you sign up, and new accounts may need our approval before they can be used.',
  ] },
  { id: 'account-responsibilities', title: 'Account responsibilities', body: [
    { list: [
      'Keep your password and connected access keys secret, and do not share an account.',
      'Give each team member only the role they need, and disable people who leave.',
      'You are responsible for what is done through your organization’s accounts.',
      `Tell us quickly if you think someone else has used your account: [${SITE.privacyEmail}](${mailto('AutomateAI account security')}).`,
    ] },
  ] },
  { id: 'eligibility', title: 'User eligibility', body: [
    'AutomateAI is for business use. You must be old enough to make a binding contract where you live, and must not be barred from using the service by law.',
  ] },
  { id: 'authorized-use', title: 'Authorized use', body: [
    'While you follow these terms, you may use AutomateAI for your organization’s own business. This right is not exclusive and cannot be transferred or resold without our written agreement.',
  ] },
  { id: 'business-responsibilities', title: 'Business responsibilities', body: [
    { list: [
      'You decide whom to message and what to say, and you are responsible for that content.',
      'You must have the right to use the contact details, files and content you add.',
      'You must follow the laws that apply to you, including those on privacy, marketing and consumer protection, and tell your customers how you use their data.',
      'You are responsible for answering privacy requests from your customers. AutomateAI gives you tools to export and delete their records.',
    ] },
  ] },
  { id: 'consent', title: 'Messaging consent requirements', body: [
    'Send marketing only to people who agreed to receive it from your business on that channel, and keep a record of that consent. Marking a contact as “opted in” is your statement that they agreed. Respect every opt-out. Importing or finding a contact is not consent.',
  ] },
  { id: 'prohibited', title: 'Prohibited activities', body: [
    'You may not use AutomateAI to:',
    { list: [
      'Send spam or messages to bought, rented or scraped lists.',
      'Deceive, defraud, impersonate, harass or threaten anyone.',
      'Break the law or the rights of others, or promote illegal goods or services.',
      'Get around sending limits, consent checks or security measures.',
      'Attack, overload or copy the service, or access another organization’s data.',
    ] },
    'The [Acceptable Use Policy](/acceptable-use) gives the full rules.',
  ] },
  { id: 'whatsapp', title: 'WhatsApp messaging restrictions', body: [
    'WhatsApp is provided by Meta. You must follow Meta’s WhatsApp Business terms and policies and our [WhatsApp Messaging Policy](/whatsapp-policy). Meta decides on template approval, messaging limits and account restrictions, and may charge you for messages. We cannot overturn its decisions.',
  ] },
  { id: 'email', title: 'Email marketing restrictions', body: [
    'Marketing email must name your business, be truthful, and include a working way to unsubscribe. Follow our [Email Marketing Policy](/email-policy) and the rules of your email provider. AutomateAI may slow or pause a campaign that causes too many bounces or complaints.',
  ] },
  { id: 'leads', title: 'Lead generation responsibilities', body: [
    'Lead Finder shows publicly available business information, which can be incomplete or out of date. Before you contact a business, check that the law allows it. A lead is not a person who agreed to marketing.',
  ] },
  { id: 'ai', title: 'AI-generated content limitations', body: [
    'AI can be wrong, incomplete or unsuitable. Check important content before you rely on it or publish it. Do not use AI replies as medical, legal or financial advice. You are responsible for messages sent from your account, including automatic ones. See the [AI Usage Policy](/ai-policy).',
  ] },
  { id: 'intellectual-property', title: 'Intellectual property', body: [
    'AutomateAI, its design and its software belong to us or our licensors. Your content and customer data remain yours. You allow us to store, process and transmit them as needed to provide the service to you.',
  ] },
  { id: 'third-parties', title: 'Third-party integrations', body: [
    'You may connect services such as Meta, Google, Resend or AI providers. Your use of them is governed by their own terms and prices. We are not responsible for changes, outages or decisions of those services.',
  ] },
  { id: 'payment', title: 'Subscription and payment terms', body: [
    'AutomateAI does not currently sell subscriptions or take payments in the app. Any fees for setup or use are those agreed with you in writing. If paid plans are introduced, their prices and cancellation terms will be shown before you buy.',
    'Charges from third parties, such as Meta’s message fees, AI usage or email services, are between you and them.',
  ] },
  { id: 'availability', title: 'Service availability', body: [
    'We work to keep AutomateAI running but do not promise that it will always be available or free of errors. It may be interrupted by maintenance, faults or problems at a third party. Keep your own copies of important data; you can export contacts at any time.',
  ] },
  { id: 'suspension', title: 'Account suspension', body: [
    'We may limit or suspend an account, campaign or connection if it breaks these terms, puts people or the service at risk, or if the law or a provider such as Meta requires it. Where it is reasonable, we will tell you why and give you a chance to put it right.',
  ] },
  { id: 'termination', title: 'Termination', body: [
    'You can stop using AutomateAI at any time and ask us to close your account on the [Data Deletion](/data-deletion#account) page. We may end your access for serious or repeated breaches, or if we stop offering the service. Export the data you need before your account is closed.',
  ] },
  { id: 'liability', title: 'Liability limitations', body: [
    'The service is provided “as is” and “as available”. As far as the law allows, we give no other warranties, and we are not liable for indirect losses, lost profit, lost data or lost business, or for actions of third-party services.',
    'Nothing in these terms limits liability or rights that cannot be limited by law.',
  ] },
  { id: 'disputes', title: 'Dispute resolution', body: [
    'If something goes wrong, please contact us first so that we can try to solve it together. If that does not work, the dispute is decided by the competent courts under the law that applies to our agreement. Mandatory rights you have where you live are not affected.',
  ] },
  { id: 'changes', title: 'Changes to terms', body: [
    'We may update these terms and will change the date at the top when we do. If you keep using AutomateAI after an update, the new terms apply. If you do not agree, stop using the service.',
  ] },
  { id: 'contact', title: 'Contact information', body: [
    `Questions about these terms: [${SITE.contact.email}](${mailto('AutomateAI terms', SITE.contact.email)}) or the [contact page](/contact).`,
  ] },
];

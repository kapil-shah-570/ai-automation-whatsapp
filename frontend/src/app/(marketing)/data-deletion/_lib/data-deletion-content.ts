import type { DocSection } from '@/components/marketing';
import { DELETION_MAILTO, SITE } from '@/config/site';

const EMAIL = `[${SITE.privacyEmail}](${DELETION_MAILTO})`;

/** Requests are handled by a person: there is no automatic deletion for whole accounts. Do not promise deadlines here until they are decided. */
export const DATA_DELETION: DocSection[] = [
  { id: 'meaning', title: 'What data deletion means', body: [
    'Deletion means removing your personal data from AutomateAI’s live system so that it can no longer be seen or used in the app. It cannot be undone. It does not delete data held by other companies, such as Meta, Google, an AI provider, or the business you talked to.',
  ] },
  { id: 'how-to-request', title: 'How to request deletion', body: [
    { steps: [
      `Email ${EMAIL}, or press “Request Data Deletion” at the top of this page.`,
      'Write from the email address the data belongs to, if you can.',
      'Say what you want deleted, using the sections below, and include the [details we need](#identity).',
    ] },
    { note: 'Never send us passwords, access tokens, one-time codes (OTPs) or API secrets. We will never ask for them.' },
  ] },
  { id: 'facebook-instagram', title: 'Facebook and Instagram data', body: [
    'If you connected a Facebook Page or Instagram account to AutomateAI:',
    { steps: [
      'In AutomateAI, open **Connections**, find the account and disconnect it. This deletes the saved access token.',
      'On Facebook, open **Settings & privacy → Settings → Apps and websites** (or **Business integrations**), find the app and remove it. This stops its access on Meta’s side.',
      `To delete the posts, results and account details already saved in AutomateAI, email ${EMAIL} with the name of the Page or Instagram account.`,
    ] },
    'Posts already published stay on Facebook and Instagram until you delete them there.',
  ] },
  { id: 'whatsapp', title: 'WhatsApp customer information', body: [
    '**If you wrote to a business on WhatsApp:** the business controls your messages. Ask it to delete your contact; its admin can do this in AutomateAI. You can also email us with your phone number and the name of the business, and we will help pass on your request. To only stop messages, reply STOP.',
    '**If you are the business:** disconnect WhatsApp under **Connections** to delete the saved access token and app secret. Delete contacts as described [below](#contacts). Messages also remain in WhatsApp on the customer’s phone.',
  ] },
  { id: 'google', title: 'Google account data', body: [
    'If you signed in with Google, AutomateAI stores your name, email address and Google account ID.',
    { steps: [
      'Open your [Google Account connections](https://myaccount.google.com/connections), choose the app and remove its access.',
      `Email ${EMAIL} to delete your AutomateAI account and the Google details saved in it.`,
    ] },
  ] },
  { id: 'gmail', title: 'Gmail integration removal', body: [
    { steps: [
      'In AutomateAI, open **Connections** and disconnect the Gmail account or support inbox. This deletes the saved credentials, and AutomateAI stops sending from or reading it.',
      'If you used Google authorization, remove the access in your [Google Account](https://myaccount.google.com/connections). If you used an app password, delete it under [App passwords](https://myaccount.google.com/apppasswords).',
      'Emails already in the AutomateAI inbox remain until you delete the contact or ask us to delete them. The originals stay in Gmail.',
    ] },
  ] },
  { id: 'contacts', title: 'Contact and conversation deletion', body: [
    'People with permission can open **Contacts**, choose one or more contacts, and choose **Delete permanently**. This removes the contact with its conversations, messages, tasks, notes and timeline straight away. Archiving a contact only hides it.',
  ] },
  { id: 'account', title: 'Account deletion', body: [
    'There is no button for deleting a whole account yet, so these requests are handled by our team.',
    { list: [
      `**Your own user account:** email ${EMAIL}. If you belong to an organization, we may need to involve its admin. An admin can disable your access at once.`,
      '**A whole organization:** an organization admin must ask. This removes its users, contacts, messages, documents, campaigns and connections, so export what you need first.',
    ] },
  ] },
  { id: 'documents', title: 'Uploaded document deletion', body: [
    'Open **Knowledge Base**, find the document and choose **Delete**. The AI stops using it. Trained answers are deleted in the same way under **Trained answers**. For other uploaded files, email us with the file name.',
  ] },
  { id: 'identity', title: 'Information required to verify identity', body: [
    'We must be sure that the request comes from the right person. Please send:',
    { list: [
      'Your full name.',
      'The email address or phone number the data is stored under.',
      'The organization or business name, if there is one.',
      'The Facebook Page or Instagram account name, for Meta data.',
    ] },
    'We may send a message to that address or number to confirm. Do not send copies of identity documents unless we ask for them.',
  ] },
  { id: 'processing', title: 'How deletion requests are processed', body: [
    { steps: [
      'A person reads your email and checks that the request comes from you.',
      'If a business controls the data, we pass the request to it or tell you how to reach it.',
      'We find the data and delete it, or explain why some of it must be kept.',
      'We reply to you when it is done.',
    ] },
    'The time needed depends on the request. We follow the time limits of the privacy law that applies to you.',
  ] },
  { id: 'exceptions', title: 'Data retention exceptions', body: [
    'We may keep a small amount of information when it is needed:',
    { list: [
      'To meet a legal duty or settle a dispute.',
      'For security, such as audit log entries.',
      'To respect an opt-out, so that you are not messaged again.',
      'In backups, until those backups are replaced.',
    ] },
  ] },
  { id: 'status', title: 'How to check request status', body: [
    `Reply to the same email conversation, or write to ${EMAIL} with the date of your request. A person will answer with its status.`,
  ] },
  { id: 'contact', title: 'Contact information', body: [
    `Data deletion and privacy: ${EMAIL}. You can also use the [contact page](/contact). Read more in the [Privacy Policy](/privacy-policy).`,
  ] },
];

import type { DocSection } from '@/components/marketing';
import { DELETION_MAILTO, mailto, SITE } from '@/config/site';

/** Written from what the code does. When data handling, a provider or a retention period changes, change it here too. */
export const PRIVACY: DocSection[] = [
  { id: 'introduction', title: 'Introduction', body: [
    `This policy explains how AutomateAI (“AutomateAI”, “we”, “us”) handles information on ${SITE.url.replace('https://', '')} and in the AutomateAI app.`,
    'AutomateAI is used by businesses to talk to their own customers. There are two kinds of information:',
    { list: [
      '**Account information** about the people who sign up for and use AutomateAI. We decide how this is used.',
      '**Customer information** that a business puts into AutomateAI or receives through it, such as contacts and messages. The business decides why and how this is used, and we process it to provide the service to that business.',
    ] },
    'If you received a message from a business that uses AutomateAI, that business is the best first contact for questions about your information. You can also [write to us](#contact).',
  ] },
  { id: 'information-we-collect', title: 'Information we collect', body: [
    'We collect what you type or upload, what arrives through the services you connect, and a limited amount of technical information about how the app is used. The next sections describe each kind.',
  ] },
  { id: 'personal-information', title: 'Personal information', body: [
    'For people with an AutomateAI account:',
    { list: [
      'Name, email address and phone number.',
      'Password, stored only as a one-way hash. We cannot read it.',
      'Role in the organization, and sign-in times.',
      'IP address and browser type of sign-ins, and the pages and actions used in the app. This is used for security and to let admins see their team’s activity.',
      'If you write to us through the contact form: your name, email address, message, and the phone number and company if you add them, with the IP address and browser type to prevent abuse.',
    ] },
  ] },
  { id: 'business-information', title: 'Business information', body: [
    { list: [
      'Organization name, time zone, branding and settings.',
      'Message templates, campaigns, workflows, trained answers and knowledge base content.',
      'Access keys and passwords for the services you connect. These are encrypted before they are stored and are not shown again.',
    ] },
  ] },
  { id: 'customer-contact-information', title: 'Customer contact information', body: [
    'Businesses can add contacts by hand, by importing a spreadsheet, from Lead Finder, or when a customer writes to them. A contact can include name, phone number, email address, company, city, language, tags, notes, tasks, custom fields, consent choices and a history of messages.',
    'The business must have a lawful reason to hold this information and to message the person.',
  ] },
  { id: 'whatsapp', title: 'WhatsApp message processing', body: [
    'Businesses connect their own WhatsApp Business account through the official WhatsApp Business Platform (Cloud API) from Meta. When a customer writes to that business, Meta delivers the message to AutomateAI. We process:',
    { list: [
      'The customer’s phone number and WhatsApp profile name.',
      'Messages in both directions, including text, photos, voice notes, documents, locations and shared contacts.',
      'Delivery information: sent, delivered, read or failed.',
      'Opt-in and opt-out choices, including replies such as STOP.',
    ] },
    'This is used to show the conversation to the business, send its replies, run its campaigns and, if the business turns it on, write automatic replies. Meta’s own terms and privacy policy also apply to messages sent over WhatsApp.',
  ] },
  { id: 'email', title: 'Email and Gmail data processing', body: [
    'A business can connect an email account or sending service to send email, and a support mailbox to receive it. We process the addresses, subject, text and attachments of those messages, and delivery results such as bounces, complaints, unsubscribes and, where the sending service reports them, opens and clicks.',
    'If a support mailbox is connected, AutomateAI reads the incoming messages so that the team can answer them in the shared inbox. It is connected only when the business enters its details, and reading stops when it is disconnected.',
  ] },
  { id: 'google', title: 'Google API data usage', body: [
    'AutomateAI uses Google services in these ways, and only when you choose them:',
    { table: { head: ['Feature', 'What it accesses', 'What it is used for'], rows: [
      ['Continue with Google', 'Your name, email address and Google account ID (scopes: openid, email, profile)', 'To create your account and sign you in'],
      ['Gmail sending', 'Permission to send email as you (scope: gmail.send). It does not allow reading your mailbox.', 'To send the messages and campaigns you create'],
      ['Gmail as a support inbox', 'Incoming email of the mailbox you connect, using an app password that you create', 'To show and answer customer email in the shared inbox'],
    ] } },
    'AutomateAI’s use and transfer of information received from Google APIs to any other app will adhere to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements. In particular:',
    { list: [
      'We use this information only to provide the features described above.',
      'We do not sell it, and we do not use it for advertising.',
      'We do not use it to develop, improve or train general AI or machine learning models.',
      'People do not read it, except with your permission, for security, to comply with the law, or where it is needed to support you at your request.',
    ] },
    'If you connect a Gmail support inbox **and** turn on AI email replies, the text of incoming messages is sent to the AI provider your organization chose, to write the reply. Your Google sign-in details are never sent to an AI provider.',
    'You can remove access at any time in your [Google Account](https://myaccount.google.com/connections). See [Data Deletion](/data-deletion#google) for the steps.',
  ] },
  { id: 'facebook-instagram', title: 'Facebook and Instagram data processing', body: [
    'If a business connects a Facebook Page or an Instagram professional account, we process the access token it provides, the account’s name and ID, the posts it creates or schedules, and engagement figures such as likes, comments and reach.',
    'If it uses social insights, we also process public posts and figures for the hashtags and public business accounts it chooses to follow.',
    'We use this only to publish the business’s posts and show it the results. We do not sell data received from Meta and do not use it for advertising. LinkedIn and TikTok accounts work in the same way.',
  ] },
  { id: 'ai', title: 'AI-powered message processing', body: [
    '**Is customer information sent to AI providers?** Yes, when a business turns on AI features. To write a reply or a draft, AutomateAI sends the provider the customer’s message, the recent conversation, and the relevant parts of the business’s trained answers and documents. Photos and voice notes are sent when the business has those features on, so that they can be described or turned into text.',
    'The business chooses the provider: OpenAI, Google Gemini, Grok (xAI), Meta AI, or another compatible service, which can be one it runs itself. Trained answers set to “send exactly” can be sent without any AI provider.',
    '**Is it used for training?** AutomateAI does not train or fine-tune AI models on your data. If a business turns on learning from past chats, AutomateAI saves question-and-answer examples for that business only, hides names, email addresses and long numbers in them, and uses them to find better answers.',
    'What an AI provider does with the data it receives, including whether it may use it for training, depends on that provider’s terms and the plan the business has with it. Businesses should check this before connecting a provider. See the [AI Usage Policy](/ai-policy).',
  ] },
  { id: 'uploads', title: 'Uploaded files and documents', body: [
    'You can upload spreadsheets of contacts, knowledge base documents, and files and pictures for messages. They are stored for your organization only. Text from knowledge base documents is split into parts so it can be searched, and the relevant parts may be sent to your AI provider to answer a question.',
  ] },
  { id: 'leads', title: 'Lead generation data', body: [
    'Lead Finder searches for businesses by keyword and place. Results come from OpenStreetMap and, if the business adds its own key, Google Places or SerpAPI. AutomateAI can then read the public website of each business, following the site’s robots.txt rules.',
    'Results can include business names, addresses, phone numbers, email addresses, websites, social pages, opening hours, ratings, services and job openings. This is public business information, but some of it may relate to a person, such as a sole trader. If you want a listing removed, [write to us](#contact).',
  ] },
  { id: 'cookies', title: 'Cookies and analytics', body: [
    'We use only the cookies needed for signing in, and browser storage for settings such as light or dark theme. We do not use third-party analytics or advertising trackers on this website. Inside the app, we record which pages and actions signed-in people use, as described above. See the [Cookie Policy](/cookie-policy).',
  ] },
  { id: 'purposes', title: 'Purpose of data collection', body: [
    { list: [
      'To provide the service: accounts, inbox, campaigns, automatic replies, workflows and reports.',
      'To sign people in and keep accounts secure.',
      'To respect consent, unsubscribes and sending limits.',
      'To find and fix problems, prevent abuse and give support.',
      'To answer people who contact us.',
      'To meet legal obligations.',
    ] },
    'We do not sell personal information.',
  ] },
  { id: 'third-parties', title: 'Third-party service providers', body: [
    'Information is shared only as needed to run the service, with:',
    { list: [
      '**Hosting and database providers**, which store the app and its data.',
      '**Meta** (WhatsApp, Facebook, Instagram), **LinkedIn** and **TikTok**, when a business connects them.',
      '**Email services** the business connects: Google, Microsoft 365, Resend, Amazon SES or another mail server.',
      '**AI providers** the business chooses, as described [above](#ai).',
      '**Lead sources**: OpenStreetMap, Google Places and SerpAPI, which receive the search words and place.',
      '**Automation tools** a business connects itself, such as n8n or its own web addresses in a workflow.',
    ] },
    'We may also share information when the law requires it, or to protect people, the service or our rights.',
  ] },
  { id: 'storage', title: 'Data storage', body: [
    'Data is stored in the app’s database and, for uploaded files, on its server. Each organization’s data is kept separate: every request is limited to the organization of the person making it.',
  ] },
  { id: 'security', title: 'Data security', body: [
    'Measures include encrypted connections (HTTPS), hashed passwords, encryption of saved access keys, role-based permissions, rate limits and an audit log. The [Security Policy](/security) describes them. No online service can promise complete security, so please use a strong password and remove access for people who leave your team.',
  ] },
  { id: 'retention', title: 'Data retention', body: [
    'Contacts, messages, documents and campaign records are kept while the organization uses AutomateAI, until the organization deletes them or asks us to. Some records are deleted automatically:',
    { table: { head: ['Record', 'Deleted automatically after'], rows: [
      ['Page and action history of team members', '365 days'],
      ['In-app notifications', '180 days'],
      ['Collected social media posts that are no longer seen', '180 days'],
      ['Connection logs', '90 days'],
      ['Generated report files', '30 days'],
      ['Sign-in sessions', '7 days without use'],
    ] } },
    'The audit log of important actions is kept for security and accountability. Copies in backups may remain for a time after deletion.',
  ] },
  { id: 'transfers', title: 'International data transfers', body: [
    'The providers listed above may process information in countries other than yours, where privacy laws can differ. Which countries are involved depends on the services a business connects.',
  ] },
  { id: 'rights', title: 'User privacy rights', body: [
    'Depending on where you live, you may have the right to know what we hold about you, get a copy, correct it, delete it, limit or object to its use, withdraw consent, and complain to a data protection authority. We do not treat anyone worse for using these rights.',
  ] },
  { id: 'access', title: 'Data access and correction', body: [
    { list: [
      '**Account holders** can change their profile in Settings. Admins can correct and export contacts.',
      '**Customers of a business** should ask that business, which can view, correct, export and delete their record in AutomateAI.',
      `Anyone can also [email us](${mailto('AutomateAI privacy request')}). We may need to confirm who you are and may pass the request to the business concerned.`,
    ] },
  ] },
  { id: 'deletion', title: 'Data deletion requests', body: [
    `You can ask for your data to be deleted by [email](${DELETION_MAILTO}). The [Data Deletion](/data-deletion) page explains each kind of data, what to include and what may be kept.`,
  ] },
  { id: 'children', title: 'Children’s privacy', body: [
    'AutomateAI is made for businesses and is not directed at children. We do not knowingly collect account information from children. If you believe a child has given us information, please contact us so that we can remove it.',
  ] },
  { id: 'changes', title: 'Changes to this policy', body: [
    'We will update this page when the way we handle information changes, and change the date at the top. Please check it from time to time.',
  ] },
  { id: 'contact', title: 'Contact information', body: [
    `For privacy questions and requests, email [${SITE.privacyEmail}](${mailto('AutomateAI privacy request')}) or use the [contact page](/contact).`,
    'Never send us passwords, one-time codes, access tokens or API keys.',
  ] },
];

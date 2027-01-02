export interface Value { title: string; text: string }

/** A line pulled out of the story and set large. */
export const PULL_QUOTE = 'Take the repetitive work off people\'s hands, without taking the human out of the relationship.';

export const STORY = [
  'Small and growing businesses run on conversations. A hotel answers the same room-rate question fifty times a day. A restaurant misses bookings because nobody saw the message after closing. A recruitment agency spends hours copying company details into spreadsheets.',
  'We built AutomateAI to take that repetitive work off people\'s hands, without taking the human out of the relationship. The platform answers what it knows, finds what you are looking for, and passes everything else to the right person on your team.',
  'It is built around the tools your customers already use, WhatsApp and email, on official APIs, with consent and privacy treated as features rather than fine print.',
];

export const MISSION: Value[] = [
  { title: 'Our mission', text: 'Give every business, whatever its size, the kind of always-on customer service and sales follow-up that used to need a large team.' },
  { title: 'Our vision', text: 'A world where no customer message goes unanswered, and people spend their time on conversations that truly need them.' },
];

export const VALUES: Value[] = [
  { title: 'People first', text: 'Automation should make customers feel heard, not handled. When in doubt, a person takes over.' },
  { title: 'Privacy by default', text: 'Each business account is sealed off from every other. We collect only what the product needs.' },
  { title: 'Honest automation', text: 'The AI says it is a virtual assistant when asked, never invents facts, and never makes promises on your behalf.' },
  { title: 'Simple to start', text: 'Useful on day one without a developer, with depth there when you need it.' },
  { title: 'Built for teams', text: 'Roles, hand-overs and a shared inbox so everyone knows who is answering what.' },
  { title: 'Always improving', text: 'We ship improvements continuously, guided by what our customers ask for.' },
];

export const PRINCIPLES = [
  'Official WhatsApp Business Cloud API and your own email provider, never unofficial workarounds',
  'Marketing only to people who opted in, with unsubscribes honoured automatically',
  'Sensitive topics such as refunds, legal or medical questions always go to a human',
  'A full audit trail, so admins can see who did what and when',
  'Your data can be exported at any time',
] as const;

export const FACTS = [
  { value: '2', label: 'Channels in one inbox', note: 'WhatsApp and email' },
  { value: '24/7', label: 'Replies', note: 'Nights, weekends, holidays' },
  { value: '6', label: 'Team roles', note: 'From admin to viewer' },
  { value: '1 click', label: 'Leads to contacts', note: 'From search to CRM' },
];

export interface Capability { title: string; problem: string; text: string; href: string }

export const CAPABILITIES: Capability[] = [
  { title: 'WhatsApp automation', problem: 'messages are spread over phones, and some are missed.', text: 'one shared inbox on the official API, with templates and campaigns.', href: '/services#whatsapp' },
  { title: 'Email automation', problem: 'campaigns land in spam or reach people who never asked.', text: 'consent, sending limits and domain checks before every send.', href: '/services#email' },
  { title: 'AI customer support', problem: 'your team types the same answers all day.', text: 'replies from your own answers and documents, and a person when it is unsure.', href: '/services#auto-reply' },
  { title: 'Lead generation', problem: 'finding suitable businesses by hand takes hours.', text: 'search by place and category, with public contact details and filters.', href: '/services#leads' },
  { title: 'Contacts and CRM', problem: 'customer details live in several spreadsheets.', text: 'one record for each customer, with history, notes, tasks and consent.', href: '/services#crm' },
  { title: 'Business workflows', problem: 'follow-ups are forgotten on busy days.', text: 'reminders, follow-ups and approvals that run by themselves.', href: '/services#workflows' },
];

export const WHY = [
  'Official APIs only, so you do not depend on tools that WhatsApp forbids',
  'You choose your AI provider and your email service',
  'Consent and opt-outs are checked every time before marketing is sent',
  'People can read, correct and take over any conversation',
  'Roles and an audit log for teams',
];

export const TECHNOLOGY = [
  'AutomateAI is a web app, so there is nothing to install. Messages are processed in queues, so a large campaign does not hold up replies to customers.',
  'The AI searches your own answers and documents before it writes, and you can change the AI provider without teaching it again.',
  'Access keys are encrypted, each organization’s data is kept separate, and incoming events are checked for a valid signature.',
];

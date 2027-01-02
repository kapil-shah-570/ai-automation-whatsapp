import type { DocSection } from '@/components/marketing';
import { mailto, SITE } from '@/config/site';

export const WHATSAPP_POLICY: DocSection[] = [
  { id: 'cloud-api', title: 'Official WhatsApp Business Cloud API', body: [
    'AutomateAI sends and receives WhatsApp messages only through the official WhatsApp Business Platform (Cloud API) from Meta. Each business connects its own WhatsApp Business account and number. AutomateAI is not part of Meta or WhatsApp.',
  ] },
  { id: 'opt-in', title: 'Customer opt-in requirements', body: [
    'A business must have permission before it sends marketing. A person should know that they are agreeing to WhatsApp messages and which business will send them. AutomateAI sends campaign and workflow marketing only to contacts recorded as opted in. Imported contacts are never messaged automatically.',
  ] },
  { id: 'customer-initiated', title: 'Customer-initiated conversations', body: [
    'When a customer writes first, the business may answer the question. Writing to a business is not permission to receive marketing.',
  ] },
  { id: 'window', title: '24-hour customer service window', body: [
    'For 24 hours after a customer’s last message, the business can reply freely. After that, WhatsApp allows only approved templates. AutomateAI checks this before sending, and blocks a free-form message when the window is closed.',
  ] },
  { id: 'templates', title: 'Approved message templates', body: [
    'Templates are message texts that Meta reviews. They can be written in AutomateAI and sent to Meta for review. Only Meta can approve, reject or pause them. Choose the right category: marketing, utility or authentication.',
  ] },
  { id: 'marketing', title: 'Marketing messages', body: [
    'Offers, news, invitations and reminders to buy are marketing. They need opt-in, must be honest and relevant, and should tell people how to stop.',
  ] },
  { id: 'utility', title: 'Utility messages', body: [
    'Utility messages are about something the customer already did or asked for, such as an order, a booking or a payment. Do not hide promotions in them.',
  ] },
  { id: 'authentication', title: 'Authentication messages', body: [
    'Authentication templates send one-time codes to confirm who someone is. Use them only when the person asked for the code. Never ask customers to send a code back in a chat.',
  ] },
  { id: 'opt-out', title: 'Subscriber opt-out', body: [
    'Anyone can stop messages at any time, without giving a reason. A business must also record opt-outs it receives in other ways. AutomateAI checks opt-outs again at the moment of sending.',
  ] },
  { id: 'stop', title: 'STOP and UNSUBSCRIBE handling', body: [
    'Reply with one of these words on its own, in capitals or small letters:',
    { table: { head: ['To stop messages', 'To start again'], rows: [['STOP, STOP ALL, UNSUBSCRIBE, OPT OUT, END or QUIT', 'START, SUBSCRIBE, OPT IN or UNSTOP']] } },
    'The contact is opted out automatically and gets one confirmation. If you keep getting messages, block the sender in WhatsApp and [report it to us](/acceptable-use#reporting).',
  ] },
  { id: 'frequency', title: 'Messaging frequency controls', body: [
    'AutomateAI limits how many marketing messages a contact can receive in a week. The limit is three unless the business changes it. It also has quiet hours, a sending speed limit, and follows the daily limit Meta gives each number.',
  ] },
  { id: 'ai', title: 'AI automatic replies', body: [
    'A business can let AI answer messages from its trained answers and documents. The assistant says that it is a virtual assistant when asked. Each business is responsible for what its assistant sends. See the [AI Usage Policy](/ai-policy).',
  ] },
  { id: 'escalation', title: 'Human support escalation', body: [
    'Customers must be able to reach a person. The assistant passes a conversation to the team when it is unsure, when a topic is sensitive, or when the customer asks for a person. Businesses should answer these conversations promptly.',
  ] },
  { id: 'quality', title: 'Account quality requirements', body: [
    'Meta rates each number from the feedback of the people who receive its messages. Blocks and reports lower the rating and can reduce limits or stop sending. Keep messages wanted and relevant, and stop a campaign that gets poor feedback. AutomateAI can pause a campaign when too many messages fail.',
  ] },
  { id: 'meta-policies', title: 'Meta platform policy compliance', body: [
    'Every business must follow the [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy) and the other terms it accepted from Meta, including rules on what may be sold. If our policy and Meta’s rules differ, follow the stricter one.',
    `Questions: [${SITE.contact.email}](${mailto('AutomateAI WhatsApp policy', SITE.contact.email)}).`,
  ] },
];

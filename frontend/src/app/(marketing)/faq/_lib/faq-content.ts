import type { DocGroup } from '@/components/marketing';

type Qa = [question: string, answer: string];

const QUESTIONS: [id: string, title: string, items: Qa[]][] = [
  ['general', 'General', [
    ['What is AutomateAI?', 'AutomateAI is business software for customer messaging. It brings WhatsApp and email into one inbox, answers common questions with AI, and helps you run campaigns, find leads and automate follow-ups.'],
    ['Who is it for?', 'Businesses that get many customer messages, such as hotels, restaurants, clinics, shops, schools and recruitment agencies.'],
    ['Do I need technical knowledge?', 'Not for daily work. Connecting WhatsApp takes a few steps in Meta’s website, and the [Help Center](/help#connect-whatsapp) explains each one.'],
    ['Can I use only some of the features?', 'Yes. Connect and switch on only what you need.'],
    ['Is AutomateAI part of Meta, WhatsApp or Google?', 'No. It is an independent product that connects to their official services.'],
  ]],
  ['whatsapp', 'WhatsApp integration', [
    ['Does it use the official WhatsApp API?', 'Yes. It uses only the official WhatsApp Business Platform (Cloud API) from Meta.'],
    ['Can I use my existing WhatsApp number?', 'Often yes, but a number that is used in the WhatsApp app may need to be moved first, which can affect that app. Read Meta’s instructions before you start, or use a new number.'],
    ['Can I use Meta’s test number?', 'Only to try things out. It can message just a few numbers that you approve in Meta. Connect a real business number to talk to customers.'],
    ['Why do I need templates?', 'WhatsApp allows free-form messages only within 24 hours of a customer’s last message. After that, you need a template approved by Meta.'],
    ['How long does template approval take?', 'Meta decides. It is often quick, but it can take longer. The status is shown in the app.'],
    ['How do customers stop WhatsApp messages?', 'They reply STOP or UNSUBSCRIBE. They are opted out automatically and can reply START to return.'],
    ['Does Meta charge for messages?', 'Meta may charge your business for some messages, depending on the type and country. You pay Meta directly. See its current WhatsApp pricing.'],
  ]],
  ['email', 'Email integration', [
    ['Which email services can I connect?', 'Gmail, Microsoft 365, cPanel and other SMTP mailboxes, Resend and Amazon SES.'],
    ['Why does Gmail reject my normal password?', 'Google requires an app password for this. Turn on 2-Step Verification, create an app password and use it in Connections.'],
    ['Can AutomateAI read my whole Gmail mailbox?', 'Not through sign-in or Gmail sending. If you connect a support inbox, it reads email that arrives after you connect it.'],
    ['How do I keep emails out of spam?', 'Set up SPF, DKIM and DMARC, start with small sends and write only to people who agreed. Nobody can guarantee that every email reaches the inbox.'],
    ['Can I answer customer email in the same inbox?', 'Yes. Connect your support mailbox under **Connections → Receive emails**.'],
  ]],
  ['ai', 'AI automation', [
    ['Which AI does it use?', 'You choose: OpenAI, Google Gemini, Grok, Meta AI or another compatible service, with your own key.'],
    ['Can it work without AI?', 'Yes. Trained answers set to “Send exactly” work without an AI provider, and so do the inbox, contacts and campaigns.'],
    ['Will the AI make mistakes?', 'It can. It answers from your content and hands over when it is unsure, which lowers the risk but does not remove it. Review its replies regularly.'],
    ['When does a person take over?', 'When the AI is unsure, when the topic is sensitive, such as a refund, or when the customer asks for a person.'],
    ['Which languages can it reply in?', 'It tries to answer in the customer’s language, including English, Nepali and romanized Nepali. Quality depends on the AI provider, so test your languages.'],
    ['Does it understand voice notes and photos?', 'Yes, if you turn these features on and your AI provider supports them.'],
  ]],
  ['leads', 'Lead generation', [
    ['Where do leads come from?', 'From OpenStreetMap, which is free, or from Google Places or SerpAPI with your own key. Public details can be added from each business’s website.'],
    ['Are the details always correct?', 'No. Public information can be old or incomplete. Check it before you rely on it.'],
    ['Can I send marketing to all my leads?', 'No. A lead did not agree to marketing. Check the law where the business is, contact it personally, and get consent first.'],
    ['Can I download my leads?', 'Yes, as Excel or CSV. You can also add the ones you choose to your contacts.'],
  ]],
  ['crm', 'Contacts and CRM', [
    ['How do I import contacts?', 'Upload an .xlsx or .csv file under **Imports** and match the columns. The [guide](/help#import-contacts) shows the steps.'],
    ['What happens with duplicates?', 'They are detected during the import, so that you do not get the same person twice.'],
    ['Can I add my own fields?', 'Yes. Create custom fields and use them in segments and messages.'],
    ['What is a segment?', 'A group of contacts made from rules, such as a city, tag or recent activity. It stays up to date by itself.'],
  ]],
  ['campaigns', 'Campaign management', [
    ['Who receives a campaign?', 'Only contacts in your audience who may be messaged. People who opted out, or did not agree to marketing, are skipped, and the summary shows why.'],
    ['Can I schedule a campaign?', 'Yes. Send it now or choose a date and time.'],
    ['Why was my campaign paused?', 'Too many bounces, complaints or failed messages pause a campaign to protect your sender reputation. Fix the cause before you continue.'],
    ['How many messages can I send?', 'It depends on your number’s limit at Meta or your email provider’s limit. AutomateAI follows them and continues on later days if needed.'],
    ['Can I see who received and read a message?', 'You can see sent, delivered, read and failed. Read results are not complete, because people can turn off read receipts or block images.'],
  ]],
  ['security', 'Security', [
    ['How are my passwords and keys stored?', 'Your AutomateAI password is stored as a hash that we cannot read. Keys for connected services are encrypted. See the [Security Policy](/security).'],
    ['Can other businesses see my data?', 'No. Each organization sees only its own data.'],
    ['Can I limit what my team sees?', 'Yes. Give each person a role. Important actions are recorded in an audit log.'],
    ['How do I report a security problem?', 'Follow the steps in the [Security Policy](/security#disclosure). Please report it privately.'],
  ]],
  ['privacy', 'Privacy', [
    ['Is customer data sent to AI companies?', 'Only if you turn on AI features. Then the message and the information needed for an answer go to the provider you chose. See the [Privacy Policy](/privacy-policy#ai).'],
    ['Do you use my data to train AI?', 'AutomateAI does not train AI models on your data. Your AI provider’s own terms decide what it does, so check them.'],
    ['Do you sell data?', 'No.'],
    ['How do I delete my data?', 'Follow the steps on the [Data Deletion](/data-deletion) page.'],
    ['Does this website use tracking cookies?', 'No. Only sign-in cookies are used. See the [Cookie Policy](/cookie-policy).'],
  ]],
  ['account', 'Account management', [
    ['How do I add a team member?', 'Open **Team**, choose **Invite a team member** and pick a role. They get a link to join.'],
    ['I forgot my password. What now?', 'Use [Forgot password](/forgot-password). If you signed up with Google, choose **Continue with Google**.'],
    ['Why is my new account waiting?', 'New accounts may need approval before they can be used. Contact us if it takes longer than you expect.'],
    ['How do I close my account?', 'Export what you need, then send us a request from the [Data Deletion](/data-deletion#account) page.'],
  ]],
  ['billing', 'Billing', [
    ['How much does AutomateAI cost?', 'There are no plans or payments in the app at the moment. [Contact us](/contact) to talk about what you need.'],
    ['What other costs could I have?', 'The services you connect may charge you directly, such as Meta for messages, an AI provider for usage, or an email service.'],
  ]],
  ['troubleshooting', 'Troubleshooting', [
    ['WhatsApp says connected, but no messages arrive. Why?', 'Check three things: you connected your real number and not the test number, your Meta app is published, and the webhook receives **messages**. See the [webhook guide](/help#webhooks).'],
    ['What does error 131030 mean?', 'The recipient is not on the allowed list of Meta’s test number. Connect your real business number.'],
    ['Why does my WhatsApp token stop working?', 'You probably used a temporary token. Create a permanent system user token and save it in Connections.'],
    ['Why does the AI not answer?', 'Check that a provider is connected, replies are turned on, and your trained answers or documents cover the question.'],
    ['Where can I get more help?', 'Search the [Help Center](/help) or [contact us](/contact).'],
  ]],
];

const slug = (q: string) => q.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const plain = (a: string) => a.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '');

export const FAQ: DocGroup[] = QUESTIONS.map(([id, title, items]) => ({ id, title, items: items.map(([q, a]) => ({ id: slug(q), title: q, body: [a] })) }));
/** The same answers without links or bold, for search engines. */
export const FAQ_PLAIN = QUESTIONS.flatMap(([, , items]) => items.map(([q, a]) => ({ q, a: plain(a) })));

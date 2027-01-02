import type { FaqItem } from '@/components/marketing';

/** Short facts under the hero. */
export const HERO_POINTS = ['Official WhatsApp Business Platform', 'Replies in the customer\'s language', 'Hands over when unsure', 'OpenAI · Gemini · Grok · Meta AI'];

/** Services it connects to (names only: no logos, no implied partnership). */
export const WORKS_WITH = ['WhatsApp Business', 'Gmail', 'SMTP', 'Amazon SES', 'Resend', 'OpenAI', 'Google Gemini', 'Grok', 'Meta AI', 'Facebook', 'Instagram', 'LinkedIn', 'TikTok'];

export interface Point { title: string; text: string }

/** The everyday problems it solves. */
export const PROBLEMS: Point[] = [
  { title: 'The same question, fifty times a day', text: 'Prices, opening hours, availability. Your team types the same answers again and again, and customers wait while they do.' },
  { title: 'Messages that arrive after closing', text: 'A booking enquiry at 11pm is a lost booking by morning. Customers expect an answer now, not when you open.' },
  { title: 'Leads living in spreadsheets', text: 'Finding the right businesses, copying their details and following up by hand eats the hours you meant to spend selling.' },
];

export type TourVisual = 'inbox' | 'auto-reply' | 'leads' | 'campaigns';
export interface TourItem { id: string; name: string; title: string; text: string; points: string[]; visual: TourVisual }

/** The four main parts of the product, shown with a picture of each. */
export const TOUR: TourItem[] = [
  {
    id: 'inbox', name: 'Shared inbox', visual: 'inbox', title: 'One inbox for WhatsApp and email',
    text: 'Every conversation from your official WhatsApp number and your support mailbox, in one place your whole team can work from.',
    points: ['Voice notes transcribed, photos and documents read', 'Assign, hand over and see who is replying', 'Each person sees only what their role allows'],
  },
  {
    id: 'auto-reply', name: 'AI auto-reply', visual: 'auto-reply', title: 'Answers that come from your business, not a guess',
    text: 'It first works out what the customer is really asking, then answers from your trained answers, your documents and how your team has replied before.',
    points: ['Exact answers you wrote are sent word for word', 'Unsure, sensitive or upset? A person takes over', 'Replies in English, Nepali and other languages'],
  },
  {
    id: 'leads', name: 'Lead Finder', visual: 'leads', title: 'Find the businesses you want to sell to',
    text: 'Search by keyword and place. It reads each website for emails, services and hiring, so you know who to call and what to say.',
    points: ['Phones, emails, websites and social pages', 'Spreadsheet-style filters, Excel and CSV', 'Add the ones you choose to contacts in one click'],
  },
  {
    id: 'campaigns', name: 'Campaigns', visual: 'campaigns', title: 'Campaigns that respect the inbox',
    text: 'Send WhatsApp templates and emails to the people who asked to hear from you, with sensible limits and clear results.',
    points: ['Only to contacts who gave consent', 'Quiet hours, daily limits and spam checks', 'Sent, delivered, read and replies per campaign'],
  },
];

/** What happens to every incoming message, in order. Mirrors the real auto-reply. */
export const PIPELINE: Point[] = [
  { title: 'Exact match', text: 'If you trained an exact answer for this question, it is sent as you wrote it. No AI needed.' },
  { title: 'Understand', text: 'Otherwise the AI reads the message with the chat so far: what is asked, which language, how they feel.' },
  { title: 'Look it up', text: 'It searches your trained answers, documents and your team\'s past replies for what was understood.' },
  { title: 'Answer or hand over', text: 'Confident and grounded? It replies. Unsure or sensitive? Your team gets it, and the customer is told.' },
];

/** Everything else in the product, as a short index. */
export const FEATURES: Point[] = [
  { title: 'Trained answers', text: 'Teach exact replies for common questions, with the other ways people ask them.' },
  { title: 'Knowledge base', text: 'Upload price lists, menus and policies as PDF, Word or web pages.' },
  { title: 'Learns from chats', text: 'Picks up how your team answers, with personal details hidden.' },
  { title: 'Contacts & segments', text: 'Import from Excel, track consent, build segments from rules.' },
  { title: 'Workflows', text: 'Follow-ups, reminders and approvals with a visual builder.' },
  { title: 'Social posts', text: 'Write and schedule posts for Facebook, Instagram, LinkedIn and TikTok.' },
  { title: 'Reports', text: 'Messages sent, delivered and read, per person and per day.' },
  { title: 'Admin console', text: 'Who is online, what they did, and hand-over of their work.' },
];

export interface UseCase { industry: string; ask: string; how: string }

/** Who it is for, with a message they get every day. */
export const USE_CASES: UseCase[] = [
  { industry: 'Hotels & resorts', ask: 'Do you have a double room this Friday?', how: 'Answers rates from your price list; the booking goes to the front desk.' },
  { industry: 'Restaurants', ask: 'Are you open on Saturday night? Table for 6?', how: 'Gives your hours and menu; reservations are handed to staff.' },
  { industry: 'Clinics', ask: 'Which doctor is in tomorrow morning?', how: 'Shares the schedule; anything medical always goes to a person.' },
  { industry: 'Recruitment', ask: 'Is the Dubai position still open?', how: 'Answers from current openings; Lead Finder finds companies hiring.' },
  { industry: 'Shops', ask: 'kati ho yo jacket ko price?', how: 'Understands the romanized Nepali and replies with the price.' },
  { industry: 'Education', ask: 'When is the next intake and what are the fees?', how: 'Answers both questions in one reply, from your brochure.' },
];

/** Why it is safe to use. */
export const TRUST_POINTS: Point[] = [
  { title: 'Official APIs only', text: 'The WhatsApp Business Platform and your own email provider. No unofficial tricks that get numbers banned.' },
  { title: 'Your data stays yours', text: 'Every business account is sealed off from every other. People see only what their role allows.' },
  { title: 'Consent built in', text: 'Marketing goes only to people who opted in. Unsubscribes are honoured automatically.' },
  { title: 'A record of everything', text: 'An audit trail of who did what, and exports of your data whenever you want them.' },
];

export const HOME_FAQ: FaqItem[] = [
  { q: 'Do I need the official WhatsApp Business API?', a: 'Yes. AutomateAI connects to the official WhatsApp Business Platform (Cloud API) from Meta, so your number stays safe and messages are delivered reliably. We guide you through connecting it.' },
  { q: 'Will the AI make things up?', a: 'No. It answers only from your trained answers, your documents and your team\'s past replies. When it is not sure, or a topic is sensitive such as a refund, it hands the conversation to your team and can tell the customer someone will follow up.' },
  { q: 'Which AI does it use?', a: 'Your choice: OpenAI, Google Gemini, Grok or Meta AI. You can even use one for customer replies and another for everything else. Trained answers set to "send exactly" work with no AI at all.' },
  { q: 'Can it reply in Nepali and other languages?', a: 'Yes. It replies in the language the customer writes in, including romanized Nepali, and understands voice notes too.' },
  { q: 'Can my whole team use it?', a: 'Yes. Invite your team with roles such as admin, marketing manager, support agent or viewer. Everyone works in the same inbox, and admins see who did what.' },
  { q: 'Where do new leads come from?', a: 'Lead Finder searches businesses by keyword and place using free map data or your own Google Places or SerpAPI key, then reads their websites for emails, services and job openings.' },
];

import type { FaqItem } from '@/components/marketing';

export interface Service { id: string; name: string; summary: string; title: string; text: string; points: string[] }

/** Every service, in the order shown. `id` is the anchor used by links like /services#leads. */
export const SERVICES: Service[] = [
  {
    id: 'whatsapp', name: 'WhatsApp automation', summary: 'Shared inbox, templates and bulk sends on the official API.',
    title: 'WhatsApp, the way your customers want it',
    text: 'Connect your WhatsApp Business number through the official Cloud API. Your whole team works from one inbox, and approved templates let you reach customers outside the 24-hour window.',
    points: ['Shared team inbox with hand-over between people', 'Voice notes transcribed, photos and documents read', 'Message templates created, edited and deleted in the app', 'Bulk sends with quiet hours, speed limits and delivery tracking'],
  },
  {
    id: 'auto-reply', name: 'AI auto-reply', summary: 'Instant answers from what you teach it, with people in control.',
    title: 'An assistant that knows your business',
    text: 'Add your documents and teach answers to common questions. The auto-reply sends exact answers, writes replies from your facts, and hands over to a person when unsure.',
    points: ['Trained answers sent word for word, even without an AI key', 'Matching by meaning, in English, Nepali and other languages', 'Suggestions mined from your past chats and your team\'s replies', 'Confidence threshold, escalation words and a holding reply'],
  },
  {
    id: 'email', name: 'Email campaigns', summary: 'Templates, campaigns and inbox placement checks.',
    title: 'Email that lands in the inbox',
    text: 'Send from Gmail, SMTP, Amazon SES or Resend. Build templates, target segments and check spam risk before you hit send.',
    points: ['Reusable templates, no approval steps', 'Daily sending limits and warm-up for new domains', 'Domain checks (SPF, DKIM, DMARC) with plain-language fixes', 'Opens, clicks, bounces and unsubscribes tracked'],
  },
  {
    id: 'leads', name: 'Lead Finder', summary: 'Businesses by place and category, with contacts and signals.',
    title: 'Find the businesses you want to sell to',
    text: 'Search by keyword and location using free map data, or your own Google Places or SerpAPI key for more results. Websites are read for emails, services and hiring.',
    points: ['Names, addresses, phones, emails, websites and social pages', 'Services such as pools, bars and spas for hotels and restaurants', 'Hiring and international hiring signals for recruiters', 'Spreadsheet-style filters, Excel and CSV downloads'],
  },
  {
    id: 'crm', name: 'Contacts & CRM', summary: 'One timeline per customer, with consent and segments.',
    title: 'Every customer, one clear history',
    text: 'Import contacts from spreadsheets, keep consent up to date and see every message, note and task on a single timeline.',
    points: ['Import from Excel or CSV with duplicate checks', 'Consent tracking for WhatsApp and email marketing', 'Segments built from rules, tags and activity', 'Tasks, notes and follow-ups assigned to your team'],
  },
  {
    id: 'workflows', name: 'Workflows', summary: 'Visual automation with triggers, branches and approvals.',
    title: 'Automate the work between conversations',
    text: 'Build follow-ups, reminders and hand-offs with a visual builder. Start from a template or design your own with triggers, conditions and branches.',
    points: ['Triggers from messages, forms, webhooks, schedules and more', 'Branches, waits, approvals and retries', 'Version history with safe publishing', 'Full run logs, step by step'],
  },
  {
    id: 'social', name: 'Social media', summary: 'Plan, publish and learn from your posts.',
    title: 'Social posts and market insights',
    text: 'Write posts with AI, schedule them for Facebook, Instagram, LinkedIn and TikTok, and track hashtags and competitors on Instagram.',
    points: ['AI-written posts in your brand voice', 'Content calendar across platforms', 'Engagement collected every day', 'Hashtag and competitor tracking'],
  },
  {
    id: 'reports', name: 'Reports & admin', summary: 'Usage, delivery and team activity at a glance.',
    title: 'Know exactly what is happening',
    text: 'Daily records of every WhatsApp and email sent, per person and per campaign, plus an admin console to manage your team.',
    points: ['Sent, delivered, read and failed counts per day', 'Every message record, filterable and exportable', 'Who is online, what they did, and hand-over of their work', 'Scheduled reports by email'],
  },
];

export interface ProcessStep { title: string; text: string }

/** How we get a new business set up. */
export const ONBOARDING: ProcessStep[] = [
  { title: 'Free consultation', text: 'Tell us how your customers reach you today. We map out what to automate first.' },
  { title: 'Connect & import', text: 'We help connect WhatsApp and email, and import your contacts and documents.' },
  { title: 'Train the assistant', text: 'Your common questions and answers go in, tested in the built-in test box.' },
  { title: 'Go live & improve', text: 'Switch on auto-reply, watch the results and keep improving with suggestions from real chats.' },
];

export const SERVICES_FAQ: FaqItem[] = [
  { q: 'Can I use only some of the services?', a: 'Yes. Everything is in one account, but you switch on only what you need, for example just the WhatsApp inbox and auto-reply.' },
  { q: 'Do you help with setting up WhatsApp?', a: 'Yes. Connecting the WhatsApp Business Cloud API needs a Meta business account; we walk you through each step and check the connection with you.' },
  { q: 'Do my templates need approval?', a: 'Not in AutomateAI. WhatsApp itself reviews each WhatsApp template, usually within minutes. Email templates are ready immediately.' },
  { q: 'Can you import my existing contacts?', a: 'Yes. Upload an Excel or CSV file; duplicates are detected and consent is recorded for each contact.' },
];

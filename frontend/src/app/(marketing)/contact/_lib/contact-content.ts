import type { FaqItem } from '@/components/marketing';
import { DELETION_MAILTO, mailto, SITE } from '@/config/site';

export const CONTACT_FAQ: FaqItem[] = [
  { q: 'How fast will you reply?', a: 'We read every message and usually reply within one working day.' },
  { q: 'I already have an account and need help.', a: 'Sign in and choose "Help with my account" as the topic, or ask your workspace admin, who can manage users, roles and settings.' },
  { q: 'Can I get a demo for my team?', a: 'Yes. Choose "Book a demo", tell us a little about your business, and we will suggest a time.' },
];

export interface ContactTeam { title: string; text: string; mail: string; href: string; link: string }

export const CONTACT_TEAMS: ContactTeam[] = [
  { title: 'General support', text: 'Questions about your account, your team or how something works.', mail: mailto('AutomateAI support', SITE.contact.email), href: '/help', link: 'Help Center' },
  { title: 'Technical support', text: 'Something shows an error or does not work. Include the exact message and the time.', mail: mailto('AutomateAI technical support', SITE.contact.email), href: '/help#common-errors', link: 'Common errors' },
  { title: 'Integration support', text: 'Help with connecting WhatsApp, Gmail, SMTP, Resend, social media or an AI provider.', mail: mailto('AutomateAI integration support', SITE.contact.email), href: '/help#connect-whatsapp', link: 'Setup guides' },
  { title: 'Privacy requests', text: 'Ask what we hold about you, or have it corrected.', mail: mailto('AutomateAI privacy request'), href: '/privacy-policy', link: 'Privacy Policy' },
  { title: 'Data deletion', text: 'Ask for your account or data to be deleted.', mail: DELETION_MAILTO, href: '/data-deletion', link: 'What to include' },
  { title: 'Security and abuse', text: 'Report a weakness, a suspicious message or misuse of AutomateAI.', mail: mailto('AutomateAI security report'), href: '/security#disclosure', link: 'How to report' },
];

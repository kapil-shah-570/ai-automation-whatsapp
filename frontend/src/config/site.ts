import { POLICY_LINKS } from './policies';

/** Used for privacy, security and data deletion requests, and as the general address when NEXT_PUBLIC_CONTACT_EMAIL is not set. */
const DEFAULT_EMAIL = 'kapilmahato776@gmail.com';

/** Public website settings: name, menu, and how people can reach you. Edit here, not in the pages. */
export const SITE = {
  name: 'AutomateAI',
  /** Live address, for canonical links, link previews and sitemap.xml. */
  url: 'https://automateai.stareurogroup.com',
  tagline: 'Customer messaging that runs itself',
  description: 'Answer customers on WhatsApp and email automatically, find new leads, and run campaigns and workflows from one place.',
  privacyEmail: DEFAULT_EMAIL,
  /** Phone and address are shown on the contact page only when set (NEXT_PUBLIC_CONTACT_PHONE / NEXT_PUBLIC_CONTACT_ADDRESS). */
  contact: {
    email: process.env.NEXT_PUBLIC_CONTACT_EMAIL || DEFAULT_EMAIL,
    phone: process.env.NEXT_PUBLIC_CONTACT_PHONE ?? '',
    address: process.env.NEXT_PUBLIC_CONTACT_ADDRESS ?? '',
    hours: 'Sunday to Friday, 9am – 6pm',
  },
} as const;

export interface SiteLink { href: string; label: string }

/** Main menu of the public website. */
export const SITE_NAV: SiteLink[] = [
  { href: '/', label: 'Home' },
  { href: '/services', label: 'Services' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
];

/** An email link with the subject filled in. */
export const mailto = (subject: string, to: string = SITE.privacyEmail) => `mailto:${to}?subject=${encodeURIComponent(subject)}`;
export const DELETION_MAILTO = mailto('AutomateAI Data Deletion Request');

/** Footer link columns. */
export const SITE_FOOTER: { title: string; links: SiteLink[] }[] = [
  { title: 'Product', links: [
    { href: '/services#whatsapp', label: 'WhatsApp Automation' },
    { href: '/services#email', label: 'Email Automation' },
    { href: '/services#auto-reply', label: 'AI Auto-Reply' },
    { href: '/services#leads', label: 'Lead Finder' },
    { href: '/services#crm', label: 'CRM' },
    { href: '/services#workflows', label: 'Workflows' },
  ] },
  { title: 'Company', links: [
    { href: '/about', label: 'About Us' },
    { href: '/services', label: 'Services' },
    { href: '/contact', label: 'Contact Us' },
  ] },
  { title: 'Resources', links: [
    { href: '/help', label: 'Help Center' },
    { href: '/faq', label: 'FAQ' },
  ] },
  { title: 'Legal', links: POLICY_LINKS },
];

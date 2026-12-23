/** Public website settings: name, menu, and how people can reach you. Edit here, not in the pages. */
export const SITE = {
  name: 'AutomateAI',
  tagline: 'Customer messaging that runs itself',
  description: 'Answer customers on WhatsApp and email automatically, find new leads, and run campaigns and workflows from one place.',
  /** Shown on the contact page when set (NEXT_PUBLIC_CONTACT_EMAIL / NEXT_PUBLIC_CONTACT_PHONE / NEXT_PUBLIC_CONTACT_ADDRESS). */
  contact: {
    email: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? '',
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

/** Footer link columns. */
export const SITE_FOOTER: { title: string; links: SiteLink[] }[] = [
  { title: 'Product', links: [
    { href: '/services#whatsapp', label: 'WhatsApp automation' },
    { href: '/services#auto-reply', label: 'AI auto-reply' },
    { href: '/services#email', label: 'Email campaigns' },
    { href: '/services#leads', label: 'Lead Finder' },
    { href: '/services#workflows', label: 'Workflows' },
  ] },
  { title: 'Company', links: [
    { href: '/about', label: 'About us' },
    { href: '/services', label: 'Services' },
    { href: '/contact', label: 'Contact' },
  ] },
  { title: 'Account', links: [
    { href: '/login', label: 'Log in' },
    { href: '/register', label: 'Create an account' },
    { href: '/forgot-password', label: 'Forgot password' },
  ] },
];

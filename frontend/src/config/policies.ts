import type { SiteLink } from './site';

/** Shown as "Last updated" on every policy and in sitemap.xml. Change it whenever the text of a policy changes. */
export const POLICIES_UPDATED = '2027-01-02';

/** Every legal page, in footer order. Used by the footer, "Related policies" and sitemap.xml. */
export const POLICY_LINKS: SiteLink[] = [
  { href: '/privacy-policy', label: 'Privacy Policy' },
  { href: '/terms', label: 'Terms and Conditions' },
  { href: '/data-deletion', label: 'Data Deletion' },
  { href: '/cookie-policy', label: 'Cookie Policy' },
  { href: '/acceptable-use', label: 'Acceptable Use Policy' },
  { href: '/security', label: 'Security Policy' },
  { href: '/whatsapp-policy', label: 'WhatsApp Messaging Policy' },
  { href: '/email-policy', label: 'Email Marketing Policy' },
  { href: '/ai-policy', label: 'AI Usage Policy' },
];
// There is no refund policy: the app has no paid plans or checkout. Add one when they exist and the terms are decided.

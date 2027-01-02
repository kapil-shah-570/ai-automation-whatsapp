import type { MetadataRoute } from 'next';
import { POLICIES_UPDATED, POLICY_LINKS } from '@/config/policies';
import { SITE, SITE_NAV } from '@/config/site';

/** Every public page. New policies are added through config/policies.ts. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [...SITE_NAV.map((l) => l.href), '/help', '/faq'];
  return [
    ...pages.map((p) => ({ url: `${SITE.url}${p === '/' ? '' : p}` })),
    ...POLICY_LINKS.map((l) => ({ url: `${SITE.url}${l.href}`, lastModified: POLICIES_UPDATED })),
  ];
}

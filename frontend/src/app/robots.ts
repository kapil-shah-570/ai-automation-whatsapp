import type { MetadataRoute } from 'next';
import { SITE } from '@/config/site';

/** Public pages may be indexed. The app itself needs a sign-in and has nothing for search engines. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/dashboard', '/conversations', '/customers', '/campaigns', '/settings', '/integrations'] },
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}

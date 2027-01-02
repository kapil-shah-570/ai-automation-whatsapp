import type { Metadata } from 'next';
import { SITE } from '@/config/site';

/** Title, description, canonical address and link preview of one public page. */
export const pageMetadata = ({ title, description, path }: { title: string; description: string; path: string }): Metadata => ({
  title,
  description,
  alternates: { canonical: path },
  openGraph: { type: 'website', siteName: SITE.name, title: `${title} · ${SITE.name}`, description, url: path },
  twitter: { card: 'summary', title: `${title} · ${SITE.name}`, description },
});

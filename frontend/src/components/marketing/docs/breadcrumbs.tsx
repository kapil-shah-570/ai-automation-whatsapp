import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { SITE } from '@/config/site';
import { JsonLd } from './json-ld';

/** "Home > This page", also given to search engines. */
export function Breadcrumbs({ path, title }: { path: string; title: string }) {
  return (
    <nav aria-label="Breadcrumb" className="print:hidden">
      <ol className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <li><Link href="/" className="hover:text-default">Home</Link></li>
        <li aria-hidden><ChevronRight className="h-3.5 w-3.5" /></li>
        <li aria-current="page" className="text-default">{title}</li>
      </ol>
      <JsonLd data={{ '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE.url },
        { '@type': 'ListItem', position: 2, name: title, item: `${SITE.url}${path}` },
      ] }} />
    </nav>
  );
}

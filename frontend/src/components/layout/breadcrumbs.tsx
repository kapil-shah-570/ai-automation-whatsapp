'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { ROUTE_LABELS } from '@/config/navigation';
import { titleCase } from '@/lib/utils';

/** Sections with no page of their own (only /send/whatsapp and /send/email exist): shown as text, not a link. */
const NO_PAGE = new Set(['/send']);

export const Breadcrumbs = () => {
  const parts = usePathname().split('/').filter(Boolean);
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-sm text-muted sm:flex">
      {parts.map((p, i) => {
        const href = `/${parts.slice(0, i + 1).join('/')}`;
        const label = ROUTE_LABELS[p] ?? (/^[a-f0-9]{24}$/.test(p) ? 'Details' : titleCase(p));
        const last = i === parts.length - 1;
        return (
          <span key={href} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
            {last ? <span className="truncate font-medium text-default" aria-current="page">{label}</span>
              : NO_PAGE.has(href) ? <span className="truncate">{label}</span>
              : <Link href={href} className="truncate hover:text-default">{label}</Link>}
          </span>
        );
      })}
    </nav>
  );
};

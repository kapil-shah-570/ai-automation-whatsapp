'use client';
import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

interface TocItem { id: string; title: string }

/** Links to the page's sections: a sticky list on wide screens that follows the reader, a folded list on small ones. */
export function TableOfContents({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState(items[0]?.id);
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => {
      const hit = entries.find((e) => e.isIntersecting);
      if (hit) setActive(hit.target.id);
    }, { rootMargin: '-15% 0px -75% 0px' });
    items.forEach((i) => { const el = document.getElementById(i.id); if (el) seen.observe(el); });
    return () => seen.disconnect();
  }, [items]);

  const links = (
    <ol className="space-y-0.5 border-l border-default text-sm">
      {items.map((i) => (
        <li key={i.id}>
          <a href={`#${i.id}`} aria-current={active === i.id ? 'location' : undefined}
            className={cn('-ml-px block border-l-2 py-1.5 pl-4 leading-snug transition-colors', active === i.id ? 'border-[var(--color-brand-500)] font-medium text-default' : 'border-transparent text-muted hover:text-default')}>{i.title}</a>
        </li>
      ))}
    </ol>
  );
  return (
    <div className="print:hidden">
      <details className="group rounded-xl border border-default bg-surface lg:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-sm font-medium [&::-webkit-details-marker]:hidden">On this page <ChevronDown aria-hidden className="h-4 w-4 transition group-open:rotate-180" /></summary>
        <nav aria-label="On this page" className="px-5 pb-5">{links}</nav>
      </details>
      <nav aria-label="On this page" className="sticky top-24 hidden max-h-[calc(100vh-8rem)] overflow-y-auto lg:block">
        <p className="mb-4 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">On this page</p>
        {links}
      </nav>
    </div>
  );
}

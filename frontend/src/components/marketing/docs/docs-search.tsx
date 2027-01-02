'use client';
import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { mailto } from '@/config/site';
import { RichText } from './rich-text';
import type { Block, DocGroup } from './types';

const textOf = (b: Block): string =>
  typeof b === 'string' ? b : 'list' in b ? b.list.join(' ') : 'steps' in b ? b.steps.join(' ') : 'sub' in b ? b.sub : 'note' in b ? b.note : b.table.rows.flat().join(' ');

/** Searchable articles or questions in groups. Everything is in the page's HTML and opens without JavaScript; the search box only filters. */
export function DocsSearch({ groups, label }: { groups: DocGroup[]; label: string }) {
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const index = useMemo(() => new Map(groups.flatMap((g) => g.items.map((i) => [i.id, `${g.title} ${i.title} ${i.body.map(textOf).join(' ')}`.toLowerCase()]))), [groups]);
  const shown = groups.map((g) => ({ ...g, items: g.items.filter((i) => words.every((w) => index.get(i.id)!.includes(w))) })).filter((g) => g.items.length);
  const count = shown.reduce((n, g) => n + g.items.length, 0);

  // A link such as /help#connect-gmail opens that article.
  useEffect(() => {
    const open = () => {
      const el = document.getElementById(window.location.hash.slice(1));
      if (el instanceof HTMLDetailsElement) { el.open = true; el.scrollIntoView(); }
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);

  return (
    <div>
      <div className="relative print:hidden">
        <Search aria-hidden className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={label} placeholder={label}
          className="h-14 w-full rounded-2xl border border-default bg-surface pl-14 pr-5 text-base text-default placeholder:text-muted focus:border-[var(--text)] focus:outline-none focus:ring-4 focus:ring-[var(--text)]/5" />
      </div>
      <p role="status" className="mt-3 min-h-5 text-sm text-muted print:hidden">{words.length > 0 && (count ? `${count} ${count === 1 ? 'result' : 'results'}` : <>Nothing found. Try another word, or <a href={mailto('AutomateAI support')} className="underline">email us</a>.</>)}</p>
      <div className="mt-8 space-y-14">
        {shown.map((g) => (
          <section key={g.id} id={g.id} aria-labelledby={`${g.id}-title`} className="scroll-mt-24">
            <h2 id={`${g.id}-title`} className="font-display text-2xl">{g.title}</h2>
            <div className="mt-5 border-t border-default">
              {g.items.map((i) => (
                <details key={i.id} id={i.id} className="group scroll-mt-24 border-b border-default">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-6 py-5 text-left text-[17px] font-medium [&::-webkit-details-marker]:hidden">
                    <h3>{i.title}</h3>
                    <Plus aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-muted transition group-open:rotate-45" />
                  </summary>
                  <div className="max-w-2xl pb-7"><RichText blocks={i.body} /></div>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

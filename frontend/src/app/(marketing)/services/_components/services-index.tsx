import { ArrowDownRight } from 'lucide-react';
import { SERVICES } from '../_lib/services-content';

/** Table of contents for the page: every service, numbered, linking to its section. */
export function ServicesIndex() {
  return (
    <nav aria-label="Services on this page" className="rounded-2xl border border-default bg-surface p-2">
      <ol>
        {SERVICES.map((s, i) => (
          <li key={s.id}>
            <a href={`#${s.id}`} className="group flex items-center gap-4 rounded-xl px-4 py-2.5 transition hover:bg-surface-2">
              <span className="w-5 font-mono text-[11px] text-muted">{String(i + 1).padStart(2, '0')}</span>
              <span className="flex-1 text-[15px]">{s.name}</span>
              <ArrowDownRight className="h-4 w-4 text-muted opacity-0 transition group-hover:opacity-100" />
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

import { Plus } from 'lucide-react';

export interface FaqItem { q: string; a: string }

/** Questions that open in place (native <details>, works without JavaScript). */
export function FaqList({ items }: { items: FaqItem[] }) {
  return (
    <div className="border-t border-default">
      {items.map((f) => (
        <details key={f.q} className="group border-b border-default">
          <summary className="flex cursor-pointer list-none items-start justify-between gap-6 py-6 text-left text-lg font-medium [&::-webkit-details-marker]:hidden">
            {f.q}
            <Plus aria-hidden className="mt-1 h-5 w-5 shrink-0 text-muted transition duration-300 group-open:rotate-45" />
          </summary>
          <p className="-mt-1 max-w-2xl pb-7 leading-relaxed text-muted">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

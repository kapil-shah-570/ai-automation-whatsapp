import { cn } from '@/lib/utils';

/** A list with short ink dashes, set like a specification sheet. */
export function CheckList({ items, className }: { items: readonly string[]; className?: string }) {
  return (
    <ul className={cn('divide-y divide-[var(--border)] border-y border-default', className)}>
      {items.map((i) => (
        <li key={i} className="flex gap-4 py-3 text-[15px] leading-relaxed">
          <span aria-hidden className="mt-[0.7em] h-px w-3 shrink-0 bg-current opacity-60" />
          <span>{i}</span>
        </li>
      ))}
    </ul>
  );
}

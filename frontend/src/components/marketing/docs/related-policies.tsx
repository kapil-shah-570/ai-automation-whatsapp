import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { POLICY_LINKS } from '@/config/policies';

/** Links to the other policies, under the text. */
export function RelatedPolicies({ current }: { current: string }) {
  return (
    <nav aria-label="Related policies" className="mt-16 border-t border-default pt-10 print:hidden">
      <h2 className="font-display text-2xl">Related policies</h2>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {POLICY_LINKS.filter((l) => l.href !== current).map((l) => (
          <li key={l.href}><Link href={l.href} className="flex items-center justify-between rounded-xl border border-default bg-surface px-4 py-3 text-sm font-medium transition hover:border-[var(--text)]">{l.label}<ArrowUpRight aria-hidden className="h-4 w-4 text-muted" /></Link></li>
        ))}
      </ul>
    </nav>
  );
}

import type { UseCase } from '../_lib/home-content';

/** One industry: a message they get every day, and how it is handled. */
export function UseCaseCard({ item }: { item: UseCase }) {
  return (
    <figure className="flex h-full flex-col rounded-2xl border border-default bg-surface p-6 transition duration-300 hover:-translate-y-1 hover:border-[var(--color-brand-200)] hover:shadow-[0_24px_50px_-28px_rgb(39_74_224/0.35)] dark:hover:border-[var(--color-brand-800)]">
      <figcaption className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--color-brand-700)] dark:text-[var(--color-brand-300)]">{item.industry}</figcaption>
      <blockquote className="mt-6 flex-1 font-display text-[1.3rem] font-semibold leading-snug tracking-[-0.02em]">“{item.ask}”</blockquote>
      <p className="mt-6 border-t border-default pt-4 text-sm leading-relaxed text-muted">{item.how}</p>
    </figure>
  );
}

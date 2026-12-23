import { Section, SectionHeading } from '@/components/marketing';
import { TRUST_POINTS } from '../_lib/home-content';

/** Why it is safe for your number, your data and your customers. */
export function TrustSection() {
  return (
    <Section>
      <SectionHeading index="06" kicker="Trust" title={<>Built to be <em>trusted</em> with your customers.</>} intro="Your WhatsApp number, your customer list and your reputation are on the line. We treat them that way." />
      <div className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-default bg-[var(--border)] sm:grid-cols-2 lg:grid-cols-4">
        {TRUST_POINTS.map((t, i) => (
          <div key={t.title} className="bg-surface p-7 transition hover:bg-[var(--color-brand-50)]/40 dark:hover:bg-surface-2">
            <p className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-brand-50)] font-mono text-[11px] font-medium text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)]/40 dark:text-[var(--color-brand-300)]">0{i + 1}</p>
            <h3 className="mt-8 text-lg font-medium">{t.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">{t.text}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

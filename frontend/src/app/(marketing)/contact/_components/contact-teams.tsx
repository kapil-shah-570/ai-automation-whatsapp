import { Mail } from 'lucide-react';
import { ArrowLink, Section, SectionHeading } from '@/components/marketing';
import { CONTACT_TEAMS } from '../_lib/contact-content';

/** Who to write to for what. Each link opens an email with the right subject. */
export function ContactTeams() {
  return (
    <Section tone="muted">
      <SectionHeading index="01" kicker="By topic" title="Write to us directly" intro="Prefer email? Choose a topic and your mail app opens with the subject filled in. Never send passwords, codes or access tokens." />
      <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CONTACT_TEAMS.map((t) => (
          <li key={t.title} className="flex flex-col rounded-2xl border border-default bg-surface p-6">
            <h3 className="text-lg font-medium">{t.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">{t.text}</p>
            <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 pt-6">
              <a href={t.mail} className="inline-flex items-center gap-1.5 text-sm font-medium underline decoration-[var(--border)] underline-offset-[6px] hover:decoration-current"><Mail aria-hidden className="h-3.5 w-3.5" /> Email us<span className="sr-only"> about {t.title}</span></a>
              <ArrowLink href={t.href}>{t.link}</ArrowLink>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

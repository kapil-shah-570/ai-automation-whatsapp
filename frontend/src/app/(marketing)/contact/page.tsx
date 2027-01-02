import { FaqSection } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { CONTACT_FAQ } from './_lib/contact-content';
import { ContactHero } from './_components/contact-hero';
import { ContactTeams } from './_components/contact-teams';

export const metadata = pageMetadata({
  path: '/contact',
  title: 'Contact us',
  description: 'Book a demo, ask about pricing or get help. We usually reply within one working day.',
});

/** Contact page. */
export default function ContactPage() {
  return (
    <>
      <ContactHero />
      <ContactTeams />
      <FaqSection index="02" title="Before you write" items={CONTACT_FAQ} />
    </>
  );
}

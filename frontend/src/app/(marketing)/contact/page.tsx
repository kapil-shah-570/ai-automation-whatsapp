import type { Metadata } from 'next';
import { FaqSection } from '@/components/marketing';
import { CONTACT_FAQ } from './_lib/contact-content';
import { ContactHero } from './_components/contact-hero';

export const metadata: Metadata = {
  title: 'Contact us',
  description: 'Book a demo, ask about pricing or get help. We usually reply within one working day.',
};

/** Contact page. */
export default function ContactPage() {
  return (
    <>
      <ContactHero />
      <FaqSection index="01" title="Before you write" items={CONTACT_FAQ} />
    </>
  );
}

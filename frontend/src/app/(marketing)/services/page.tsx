import { ArrowLink, CtaSection, FaqSection, PageHero, StartLink } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { SERVICES_FAQ } from './_lib/services-content';
import { OnboardingProcess } from './_components/onboarding-process';
import { ServiceLedger } from './_components/service-ledger';
import { ServicesIndex } from './_components/services-index';

export const metadata = pageMetadata({
  path: '/services',
  title: 'Services',
  description: 'WhatsApp automation, AI auto-reply, email campaigns, Lead Finder, CRM, workflows, social media and reports in one platform.',
});

/** Services page. */
export default function ServicesPage() {
  return (
    <>
      <PageHero kicker="Services" title={<>Everything you need to <em>win and keep</em> customers.</>}
        intro="Messaging, automation, lead generation and reporting, designed to work together from day one."
        aside={<ServicesIndex />}>
        <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
          <StartLink size="lg" />
          <ArrowLink href="/contact">Book a demo</ArrowLink>
        </div>
      </PageHero>
      <ServiceLedger />
      <OnboardingProcess />
      <FaqSection index="03" title="About our services" items={SERVICES_FAQ} />
      <CtaSection />
    </>
  );
}

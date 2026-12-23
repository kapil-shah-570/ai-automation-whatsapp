import type { Metadata } from 'next';
import { CtaSection, FaqSection } from '@/components/marketing';
import { HOME_FAQ } from './_lib/home-content';
import { FeatureIndex } from './_components/feature-index';
import { HomeHero } from './_components/home-hero';
import { ProblemSection } from './_components/problem-section';
import { ProductTour } from './_components/product-tour';
import { ReplyPipeline } from './_components/reply-pipeline';
import { TrustSection } from './_components/trust-section';
import { UseCases } from './_components/use-cases';
import { WorksWith } from './_components/works-with';

export const metadata: Metadata = {
  title: { absolute: 'AutomateAI · Every customer message, answered' },
  description: 'AI replies on WhatsApp and email from what your business knows, a shared team inbox, Lead Finder and campaigns. Your team takes over when the AI is unsure.',
};

/** Home page. */
export default function HomePage() {
  return (
    <>
      <HomeHero />
      <WorksWith />
      <ProblemSection />
      <ProductTour />
      <ReplyPipeline />
      <FeatureIndex />
      <UseCases />
      <TrustSection />
      <FaqSection index="07" items={HOME_FAQ} intro="Can't find what you're looking for? Write to us on the contact page." />
      <CtaSection />
    </>
  );
}

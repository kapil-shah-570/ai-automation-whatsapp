import { CtaSection, PageHero } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { AboutStory } from './_components/about-story';
import { FactsPanel } from './_components/facts-panel';
import { MissionVision } from './_components/mission-vision';
import { PrinciplesBand } from './_components/principles-band';
import { ValuesGrid } from './_components/values-grid';
import { WhatItDoes } from './_components/what-it-does';
import { WhyAndTechnology } from './_components/why-and-technology';

export const metadata = pageMetadata({
  path: '/about',
  title: 'About us',
  description: 'Why we built AutomateAI: always-on customer replies and sales follow-up for businesses of every size, on official APIs, with people in control.',
});

/** About page. */
export default function AboutPage() {
  return (
    <>
      <PageHero kicker="About AutomateAI" title={<>We help businesses <em>never miss</em> a customer.</>}
        intro="AutomateAI gives growing businesses the kind of always-on customer service and follow-up that used to need a large team, while keeping people in charge of the conversations that matter."
        aside={<FactsPanel />} />
      <AboutStory />
      <MissionVision />
      <ValuesGrid />
      <PrinciplesBand />
      <WhatItDoes />
      <WhyAndTechnology />
      <CtaSection title={<>Let&apos;s answer your customers <em>together.</em></>}
        text="Create an account, or tell us about your business on the contact page. A person reads every message." />
    </>
  );
}

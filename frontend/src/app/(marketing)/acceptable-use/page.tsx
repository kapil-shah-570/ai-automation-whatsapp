import { PolicyPage } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { ACCEPTABLE_USE } from './_lib/acceptable-use-content';

export const metadata = pageMetadata({ path: '/acceptable-use', title: 'Acceptable Use Policy', description: 'What you may and may not do with AutomateAI: consent, anti-spam, responsible lead generation, API use, and how to report abuse.' });

export default function AcceptableUsePage() {
  return <PolicyPage path="/acceptable-use" title="Acceptable Use Policy" sections={ACCEPTABLE_USE}
    intro="How to use AutomateAI responsibly, and what is not allowed." />;
}

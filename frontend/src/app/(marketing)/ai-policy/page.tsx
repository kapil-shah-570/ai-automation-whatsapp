import { PolicyPage } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { AI_POLICY } from './_lib/ai-policy-content';

export const metadata = pageMetadata({ path: '/ai-policy', title: 'AI Usage Policy', description: 'How AutomateAI writes AI replies, what is sent to AI providers, its limits, when a person takes over and how to report a wrong answer.' });

export default function AiPolicyPage() {
  return <PolicyPage path="/ai-policy" title="AI Usage Policy" sections={AI_POLICY}
    intro="How AI is used in AutomateAI, what it can get wrong, and who is responsible for what it sends." />;
}

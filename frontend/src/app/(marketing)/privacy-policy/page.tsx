import { PolicyPage } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { PRIVACY } from './_lib/privacy-content';

export const metadata = pageMetadata({ path: '/privacy-policy', title: 'Privacy Policy', description: 'What AutomateAI collects, how WhatsApp, email, Google and Meta data is used, when AI providers receive it, how long it is kept and how to have it deleted.' });

export default function PrivacyPolicyPage() {
  return <PolicyPage path="/privacy-policy" title="Privacy Policy" sections={PRIVACY}
    intro="What information AutomateAI handles, why, who receives it, and the choices you have." />;
}

import { PolicyPage } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { EMAIL_POLICY } from './_lib/email-policy-content';

export const metadata = pageMetadata({ path: '/email-policy', title: 'Email Marketing Policy', description: 'Permission-based email with AutomateAI: sender verification, SPF, DKIM and DMARC, unsubscribes, bounces, complaints and sending limits.' });

export default function EmailPolicyPage() {
  return <PolicyPage path="/email-policy" title="Email Marketing Policy" sections={EMAIL_POLICY}
    intro="How to send marketing email with AutomateAI that people asked for, and that arrives." />;
}

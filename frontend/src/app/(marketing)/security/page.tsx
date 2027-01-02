import { PolicyPage } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { SECURITY } from './_lib/security-content';

export const metadata = pageMetadata({ path: '/security', title: 'Security Policy', description: 'How AutomateAI protects accounts, credentials and customer data, and how to report a security problem responsibly.' });

export default function SecurityPage() {
  return <PolicyPage path="/security" title="Security Policy" sections={SECURITY}
    intro="The measures that protect your account and data, and how to report a security problem." />;
}

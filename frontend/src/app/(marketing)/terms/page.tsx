import { PolicyPage } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { TERMS } from './_lib/terms-content';

export const metadata = pageMetadata({ path: '/terms', title: 'Terms and Conditions', description: 'The rules for using AutomateAI: accounts, messaging consent, WhatsApp and email limits, AI content, third-party services, suspension and liability.' });

export default function TermsPage() {
  return <PolicyPage path="/terms" title="Terms and Conditions" sections={TERMS}
    intro="The rules for using AutomateAI. Please read them before creating an account." />;
}

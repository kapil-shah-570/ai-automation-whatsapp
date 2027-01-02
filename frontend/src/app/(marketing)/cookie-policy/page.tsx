import { PolicyPage } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { COOKIES } from './_lib/cookie-content';

export const metadata = pageMetadata({ path: '/cookie-policy', title: 'Cookie Policy', description: 'The few cookies and browser storage items AutomateAI uses to keep you signed in and remember your settings. No advertising or analytics cookies.' });

export default function CookiePolicyPage() {
  return <PolicyPage path="/cookie-policy" title="Cookie Policy" sections={COOKIES}
    intro="AutomateAI uses a few cookies, only to sign you in. It uses no advertising or analytics cookies." />;
}

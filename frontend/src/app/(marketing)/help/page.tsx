import { DocsPage } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { HELP } from './_lib/help-content';

export const metadata = pageMetadata({ path: '/help', title: 'Help Center', description: 'Step-by-step guides for AutomateAI: connect WhatsApp, Gmail, SMTP and Resend, import contacts, send campaigns, set up AI replies and fix common errors.' });

/** Help Center: searchable guides. */
export default function HelpPage() {
  return <DocsPage path="/help" title="Help Center" heading={<>How can we <em>help?</em></>} intro="Step-by-step guides for setting up and using AutomateAI." searchLabel="Search the guides" groups={HELP} />;
}

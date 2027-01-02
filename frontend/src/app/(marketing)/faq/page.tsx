import { DocsPage, JsonLd } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { FAQ, FAQ_PLAIN } from './_lib/faq-content';

export const metadata = pageMetadata({ path: '/faq', title: 'Frequently Asked Questions', description: 'Answers about AutomateAI: WhatsApp and email integration, AI replies, Lead Finder, contacts, campaigns, security, privacy, accounts, billing and troubleshooting.' });

/** All questions and answers, searchable. */
export default function FaqPage() {
  return (
    <>
      <DocsPage path="/faq" title="FAQ" heading={<>Questions, <em>answered.</em></>} intro="Short answers to what people ask most. For step-by-step guides, see the Help Center." searchLabel="Search the questions" groups={FAQ} />
      <JsonLd data={{ '@type': 'FAQPage', mainEntity: FAQ_PLAIN.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }} />
    </>
  );
}

import { PolicyPage } from '@/components/marketing';
import { pageMetadata } from '@/lib/page-metadata';
import { WHATSAPP_POLICY } from './_lib/whatsapp-policy-content';

export const metadata = pageMetadata({ path: '/whatsapp-policy', title: 'WhatsApp Messaging Policy', description: 'Opt-in, the 24-hour window, message templates, STOP and UNSUBSCRIBE, frequency limits and AI replies for WhatsApp messages sent with AutomateAI.' });

export default function WhatsAppPolicyPage() {
  return <PolicyPage path="/whatsapp-policy" title="WhatsApp Messaging Policy" sections={WHATSAPP_POLICY}
    intro="How businesses may message people on WhatsApp through AutomateAI, and how anyone can stop the messages." />;
}

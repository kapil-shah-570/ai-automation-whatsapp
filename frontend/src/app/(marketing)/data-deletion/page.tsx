import { Mail } from 'lucide-react';
import { PolicyPage } from '@/components/marketing';
import { DELETION_MAILTO } from '@/config/site';
import { pageMetadata } from '@/lib/page-metadata';
import { DATA_DELETION } from './_lib/data-deletion-content';

export const metadata = pageMetadata({ path: '/data-deletion', title: 'User Data Deletion Instructions', description: 'How to ask AutomateAI to delete your account, WhatsApp, Facebook, Instagram, Google or customer data, and what happens after you ask.' });

/** Also the "Data deletion instructions URL" in the Meta app settings. */
export default function DataDeletionPage() {
  return <PolicyPage path="/data-deletion" title="User Data Deletion Instructions" sections={DATA_DELETION}
    intro="How to have your data deleted from AutomateAI. You do not need an account to ask."
    action={<a href={DELETION_MAILTO} className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-[15px] font-semibold transition hover:bg-[var(--color-brand-700)]"><Mail aria-hidden className="h-4 w-4" /> Request Data Deletion</a>} />;
}

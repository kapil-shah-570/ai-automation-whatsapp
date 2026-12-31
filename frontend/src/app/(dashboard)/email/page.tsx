'use client';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PageHeader } from '@/components/shared/page-header';
import { Tabs } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { AccountsTab } from '@/components/email/accounts';
import { FooterTab } from '@/components/email/footer';
import { HealthTab } from '@/components/email/health';
import { MessageLog } from '@/components/messages';
import { SuppressionsTab } from '@/components/email/suppressions';
import { TemplatesTab } from '@/components/email/templates';

export default function EmailPage() {
  // Opens on a tab from the link, e.g. /email?tab=footer
  const [tab, setTab] = useState(useSearchParams().get('tab') || 'accounts');
  return (
    <RequirePermission permission="campaigns:read">
      <PageHeader title="Email" description="Sender accounts, templates, your email footer, sent and pending emails, what arrived, and the suppression list." />
      <Tabs items={[{ key: 'accounts', label: 'Accounts' }, { key: 'templates', label: 'Templates' }, { key: 'footer', label: 'Footer' }, { key: 'messages', label: 'Sent and pending' }, { key: 'health', label: 'Delivery' }, { key: 'suppressions', label: 'Suppression list' }]} value={tab} onChange={setTab} className="mb-6" />
      {tab === 'accounts' && <AccountsTab />}
      {tab === 'templates' && <TemplatesTab />}
      {tab === 'footer' && <FooterTab />}
      {tab === 'messages' && <MessageLog channel="email" />}
      {tab === 'health' && <HealthTab />}
      {tab === 'suppressions' && <SuppressionsTab />}
    </RequirePermission>
  );
}

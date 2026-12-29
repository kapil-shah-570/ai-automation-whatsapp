'use client';
import { useState } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { Tabs } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { AccountsTab } from '@/components/email/accounts';
import { MessageLog } from '@/components/messages';
import { SuppressionsTab } from '@/components/email/suppressions';
import { TemplatesTab } from '@/components/email/templates';

export default function EmailPage() {
  const [tab, setTab] = useState('accounts');
  return (
    <RequirePermission permission="campaigns:read">
      <PageHeader title="Email" description="Sender accounts, templates, sent and pending emails, and the suppression list." />
      <Tabs items={[{ key: 'accounts', label: 'Accounts' }, { key: 'templates', label: 'Templates' }, { key: 'messages', label: 'Sent and pending' }, { key: 'suppressions', label: 'Suppression list' }]} value={tab} onChange={setTab} className="mb-6" />
      {tab === 'accounts' && <AccountsTab />}
      {tab === 'templates' && <TemplatesTab />}
      {tab === 'messages' && <MessageLog channel="email" />}
      {tab === 'suppressions' && <SuppressionsTab />}
    </RequirePermission>
  );
}

'use client';
import { useState } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { Tabs } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { AccountsTab } from '@/components/email/accounts';
import { MessagesTab } from '@/components/email/messages';
import { SuppressionsTab } from '@/components/email/suppressions';
import { TemplatesTab } from '@/components/email/templates';

export default function EmailPage() {
  const [tab, setTab] = useState('accounts');
  return (
    <RequirePermission permission="campaigns:read">
      <PageHeader title="Email" description="Sender accounts, templates, delivery log and the suppression list." />
      <Tabs items={[{ key: 'accounts', label: 'Accounts' }, { key: 'templates', label: 'Templates' }, { key: 'messages', label: 'Delivery log' }, { key: 'suppressions', label: 'Suppression list' }]} value={tab} onChange={setTab} className="mb-6" />
      {tab === 'accounts' && <AccountsTab />}
      {tab === 'templates' && <TemplatesTab />}
      {tab === 'messages' && <MessagesTab />}
      {tab === 'suppressions' && <SuppressionsTab />}
    </RequirePermission>
  );
}

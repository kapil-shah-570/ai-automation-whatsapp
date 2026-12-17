'use client';
import { useState } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { Tabs } from '@/components/ui';
import { RequirePermission } from '@/components/layout/auth-guard';
import { AccountsTab } from './_components/accounts-tab';
import { MessagesTab } from './_components/messages-tab';
import { SuppressionsTab } from './_components/suppressions-tab';
import { TemplatesTab } from './_components/templates-tab';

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

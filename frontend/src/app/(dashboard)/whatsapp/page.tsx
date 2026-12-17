'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/page-header';
import { Button, NotConfiguredBanner, PageLoader, Tabs } from '@/components/ui';
import { RequirePermission } from '@/components/layout/auth-guard';
import { api } from '@/lib/api-client';
import { AnalyticsTab } from './_components/analytics-tab';
import { MessagesTab } from './_components/messages-tab';
import { SetupTab } from './_components/setup-tab';
import { TemplatesTab } from './_components/templates-tab';
import type { WaStatus } from './_lib/utils';

export default function WhatsAppPage() {
  const [tab, setTab] = useState('setup');
  const status = useQuery({ queryKey: ['whatsapp', 'status'], queryFn: () => api.get<WaStatus>('/whatsapp/status') });
  if (status.isLoading) return <PageLoader />;
  return (
    <RequirePermission permission="whatsapp:manage">
      <PageHeader title="WhatsApp" description="Official WhatsApp Business Cloud API: setup, templates, delivery logs, and analytics." />
      {!status.data?.connected && (
        <div className="mb-6"><NotConfiguredBanner title="WhatsApp is not connected" action={<Link href="/integrations"><Button size="sm">Go to Connections</Button></Link>}>
          {status.data?.lastError ?? 'Add your WhatsApp Business Account credentials to send and receive messages.'}
        </NotConfiguredBanner></div>
      )}
      <Tabs items={[{ key: 'setup', label: 'Setup' }, { key: 'templates', label: 'Templates' }, { key: 'messages', label: 'Message log' }, { key: 'analytics', label: 'Analytics' }]} value={tab} onChange={setTab} className="mb-6" />
      {tab === 'setup' && status.data && <SetupTab s={status.data} />}
      {tab === 'templates' && <TemplatesTab connected={!!status.data?.connected} />}
      {tab === 'messages' && <MessagesTab />}
      {tab === 'analytics' && <AnalyticsTab />}
    </RequirePermission>
  );
}

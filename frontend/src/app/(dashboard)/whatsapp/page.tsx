'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/page-header';
import { Button, NotConfiguredBanner, PageLoader, Tabs } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { MessageLog } from '@/components/messages';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { AnalyticsTab } from './_components/analytics-tab';
import { SetupTab } from './_components/setup-tab';
import { TemplatesTab } from './_components/templates-tab';
import type { WaStatus } from './_lib/utils';

/** WhatsApp: templates for everyone who sends campaigns; setup, logs and analytics for WhatsApp admins. */
export default function WhatsAppPage() {
  const can = usePermission();
  const admin = can('whatsapp:manage');
  const [tab, setTab] = useState(admin ? 'setup' : 'templates');
  const status = useQuery({ queryKey: ['whatsapp', 'status'], queryFn: () => api.get<WaStatus>('/whatsapp/status'), enabled: admin });
  if (admin && status.isLoading) return <PageLoader />;
  // Non-admins cannot read the connection status; the server explains if WhatsApp is not connected.
  const connected = admin ? !!status.data?.connected : true;
  const tabs = admin
    ? [{ key: 'setup', label: 'Setup' }, { key: 'templates', label: 'Templates' }, { key: 'messages', label: 'Sent and pending' }, { key: 'analytics', label: 'Analytics' }]
    : [{ key: 'templates', label: 'Templates' }];
  return (
    <RequirePermission permission="campaigns:write">
      <PageHeader title="WhatsApp" description="Official WhatsApp Business Cloud API: setup, templates, delivery logs, and analytics." />
      {admin && !status.data?.connected && (
        <div className="mb-6"><NotConfiguredBanner title="WhatsApp is not connected" action={<Link href="/integrations"><Button size="sm">Go to Connections</Button></Link>}>
          {status.data?.lastError ?? 'Add your WhatsApp Business Account credentials to send and receive messages.'}
        </NotConfiguredBanner></div>
      )}
      <Tabs items={tabs} value={tab} onChange={setTab} className="mb-6" />
      {tab === 'setup' && admin && status.data && <SetupTab s={status.data} />}
      {tab === 'templates' && <TemplatesTab connected={connected} />}
      {tab === 'messages' && admin && <MessageLog channel="whatsapp" />}
      {tab === 'analytics' && admin && <AnalyticsTab />}
    </RequirePermission>
  );
}

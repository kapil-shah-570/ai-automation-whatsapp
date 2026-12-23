'use client';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PageHeader } from '@/components/shared/page-header';
import { Tabs } from '@/components/ui';
import { FailedJobsPanel } from './_components/failed-jobs-panel';
import { usePermission } from '@/lib/permissions';
import { BrandTab } from './_components/brand-tab';
import { OrgTab } from './_components/org-tab';
import { PoliciesTab } from './_components/policies-tab';
import { ProfileTab } from './_components/profile-tab';
import { WhatsAppTab } from './_components/whatsapp-tab';

export default function SettingsPage() {
  const can = usePermission();
  const tabs = [
    { key: 'profile', label: 'Profile' },
    ...(can('settings:manage') ? [{ key: 'org', label: 'Organization' }, { key: 'brand', label: 'Brand & AI context' }, { key: 'policies', label: 'Policies' }, { key: 'jobs', label: 'Background jobs' }] : []),
    ...(can('whatsapp:manage') ? [{ key: 'whatsapp', label: 'WhatsApp Integration' }] : []),
  ];
  // Opens on a tab from the link, e.g. /settings?tab=whatsapp
  const [tab, setTab] = useState(useSearchParams().get('tab') || 'profile');
  return (
    <>
      <PageHeader title="Settings" description="Your profile and organization configuration." />
      <Tabs items={tabs} value={tab} onChange={setTab} className="mb-6" />
      {tab === 'profile' && <ProfileTab />}
      {tab === 'org' && <OrgTab />}
      {tab === 'brand' && <BrandTab />}
      {tab === 'policies' && <PoliciesTab />}
      {tab === 'jobs' && <FailedJobsPanel />}
      {tab === 'whatsapp' && <WhatsAppTab />}
    </>
  );
}

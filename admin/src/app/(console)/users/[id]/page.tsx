'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Badge, Card, ErrorState, PageLoader, StatusBadge, Tabs } from '@/components/ui';
import { ActivityFeed } from '@/features/admin/components/activity-feed';
import { useAccount } from '@/features/admin/lib/hooks';
import { timeAgo, titleCase } from '@/lib/utils';
import { LoginTab } from './_components/login-tab';
import { MessagesTab } from './_components/messages-tab';
import { SearchesTab } from './_components/searches-tab';
import { WorkTab } from './_components/work-tab';

const TABS = [{ key: 'work', label: 'Work' }, { key: 'email', label: 'Emails' }, { key: 'whatsapp', label: 'WhatsApp' }, { key: 'leads', label: 'Lead searches' }, { key: 'activity', label: 'Activity' }, { key: 'login', label: 'Login & controls' }];

/** One person: only their own work, messages, lead searches and activity, plus their login. */
export default function UserPage() {
  const { id } = useParams<{ id: string }>();
  const [tab, setTab] = useState('work');
  const q = useAccount(id);
  const u = q.data;
  return (
    <>
      <Link href="/users" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:underline"><ArrowLeft className="h-4 w-4" /> All users</Link>
      {q.isLoading && <PageLoader />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {u && (
        <>
          <PageHeader title={u.fullName} description={<>{u.email}{u.phone && ` · ${u.phone}`} · {u.organization}</>} actions={<>
            <Badge tone="blue">{titleCase(u.role)}</Badge><StatusBadge status={u.status} />
            <span className="text-sm text-muted">{u.online ? <span className="font-medium text-green-600">Online now</span> : `Last seen ${u.lastSeenAt ? timeAgo(u.lastSeenAt) : 'never'}`}</span>
          </>} />
          <Tabs className="mb-4" value={tab} onChange={setTab} items={TABS} />
          {!u.ownOrganization && ['email', 'whatsapp', 'activity'].includes(tab) && (
            <p className="mb-4 rounded-lg bg-surface-2 p-3 text-sm text-muted">This person works in another organization. Their customers’ names, addresses and message texts are private to that organization, so only times, types and results are shown.</p>
          )}
          {tab === 'work' && <WorkTab account={u} />}
          {(tab === 'email' || tab === 'whatsapp') && <MessagesTab key={tab} account={u} channel={tab} />}
          {tab === 'leads' && <SearchesTab userId={u.id} />}
          {tab === 'activity' && <Card className="p-4"><ActivityFeed userId={u.id} base="/admin/accounts" /></Card>}
          {tab === 'login' && <LoginTab key={u.email} account={u} />}
        </>
      )}
    </>
  );
}

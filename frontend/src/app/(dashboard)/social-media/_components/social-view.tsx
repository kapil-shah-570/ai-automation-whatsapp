'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Button, NotConfiguredBanner, Tabs } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { Composer } from '@/components/social/composer';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import type { SocialAccount } from '@/types/api';
import { AccountsTab } from './accounts-tab';
import { AnalyticsTab } from './analytics-tab';
import { PostModal } from './post-modal';
import { PostsTab } from './posts-tab';

export function SocialView() {
  const can = usePermission();
  const sp = useSearchParams();
  const [tab, setTab] = useState('posts');
  const [composing, setComposing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(sp.get('post'));
  const accounts = useQuery({ queryKey: ['social-accounts'], queryFn: () => api.get<SocialAccount[]>('/social/accounts') });
  return (
    <RequirePermission permission="social:read">
      <PageHeader title="Social Media" description="Publish to Facebook Pages, Instagram and LinkedIn through their official APIs, with approvals and scheduling." actions={can('social:manage') && <Button onClick={() => setComposing(true)}><Plus className="h-4 w-4" /> New post</Button>} />
      {accounts.data && !accounts.data.length && <div className="mb-6"><NotConfiguredBanner title="No social accounts connected" action={<Link href="/integrations"><Button size="sm">Connect accounts</Button></Link>}>Connect a Facebook Page, Instagram business account or LinkedIn page to publish.</NotConfiguredBanner></div>}
      <Tabs items={[{ key: 'posts', label: 'Posts' }, { key: 'accounts', label: 'Accounts' }, { key: 'analytics', label: 'Analytics' }]} value={tab} onChange={setTab} className="mb-6" />
      {tab === 'posts' && <PostsTab onOpen={setOpenId} />}
      {tab === 'accounts' && <AccountsTab accounts={accounts.data ?? []} />}
      {tab === 'analytics' && <AnalyticsTab />}
      {composing && <Composer onClose={() => setComposing(false)} />}
      {openId && <PostModal id={openId} onClose={() => setOpenId(null)} />}
    </RequirePermission>
  );
}

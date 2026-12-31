'use client';
import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { MailPlus } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Button, Tabs } from '@/components/ui';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { useAuthStore } from '@/stores/auth-store';
import type { Invitation, RolesInfo } from '../_lib/utils';
import { InvitationsTab } from './invitations-tab';
import { InviteModal } from './invite-modal';
import { PeopleTab } from './people-tab';
import { RequestsTab } from './requests-tab';

/** Signup requests (platform owner), the team, and invitations. The open tab is kept in the address as ?tab=. */
export function TeamView() {
  const manage = usePermission()('users:manage');
  const owner = useAuthStore((s) => !!s.me?.platformOwner);
  const router = useRouter();
  const pathname = usePathname();
  const asked = useSearchParams().get('tab');
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<RolesInfo>('/roles') });
  const invites = useQuery({ queryKey: ['invitations'], queryFn: () => api.get<Invitation[]>('/users/invitations'), enabled: manage });
  const waiting = useQuery({ queryKey: ['signup-requests-count'], queryFn: () => api.list('/admin/signups?status=pending&limit=1'), enabled: owner, refetchInterval: 60_000 });
  const [inviteOpen, setInviteOpen] = useState(false);
  const tabs = [
    ...(owner ? [{ key: 'requests', label: 'Signup requests', count: waiting.data?.meta.total }] : []),
    { key: 'people', label: 'Team' },
    ...(manage ? [{ key: 'invitations', label: 'Invitations', count: invites.data?.filter((i) => i.status === 'pending').length }] : []),
  ];
  const tab = tabs.find((t) => t.key === asked)?.key ?? tabs[0]!.key;
  return (
    <>
      <PageHeader title="Team & invitations" description={owner ? 'Accept new signups, manage your team, and invite people.' : 'Manage your team and invite people.'} actions={manage && <Button onClick={() => setInviteOpen(true)}><MailPlus className="h-4 w-4" /> Invite</Button>} />
      <Tabs className="mb-4" value={tab} onChange={(k) => router.replace(`${pathname}?tab=${k}`)} items={tabs} />
      {tab === 'requests' && <RequestsTab />}
      {tab === 'people' && <PeopleTab roles={roles.data} />}
      {tab === 'invitations' && <InvitationsTab roles={roles.data} query={invites} />}
      <InviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} roles={roles.data} />
    </>
  );
}

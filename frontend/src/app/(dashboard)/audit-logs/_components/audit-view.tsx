'use client';
import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Button, Tabs } from '@/components/ui';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';
import { PeopleTab } from './people-tab';
import { RecordsTab } from './records-tab';

/** People first; a chosen person (kept in the address as ?user=) opens their own log. */
export function AuditView() {
  const router = useRouter();
  const pathname = usePathname();
  const userId = useSearchParams().get('user') ?? undefined;
  const owner = useAuthStore((s) => !!s.me?.platformOwner);
  const [tab, setTab] = useState('people');
  const open = (id: string) => router.push(`${pathname}?user=${id}`);
  const person = useQuery({
    queryKey: ['audit-person', userId, owner],
    queryFn: () => api.get<{ fullName: string; email: string }>(owner ? `/admin/accounts/${userId}` : `/users/${userId}`),
    enabled: !!userId,
  });
  if (userId) {
    return (
      <>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => router.push(pathname)}><ArrowLeft className="h-4 w-4" /> Everyone</Button>
          <div><p className="font-semibold">{person.data?.fullName ?? 'One person'}</p><p className="text-xs text-muted">{person.data?.email}</p></div>
        </div>
        <RecordsTab key={userId} userId={userId} showOrganization={false} />
      </>
    );
  }
  return (
    <>
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ key: 'people', label: 'Each person' }, { key: 'records', label: 'All records' }]} />
      {tab === 'people' ? <PeopleTab showOrganization={owner} onOpen={(p) => open(p.id)} /> : <RecordsTab showOrganization={owner} onPerson={open} />}
    </>
  );
}

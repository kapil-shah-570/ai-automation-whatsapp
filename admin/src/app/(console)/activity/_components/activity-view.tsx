'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Users } from 'lucide-react';
import { Card, CardHeader, Select } from '@/components/ui';
import { useAdminOverview } from '@/features/admin/lib/hooks';
import { ActivityFeed } from '@/features/admin/components/activity-feed';
import { mainAppUrl } from '@/lib/main-app';

/** What one chosen person did, newest first. */
export function ActivityView() {
  const router = useRouter();
  const pathname = usePathname();
  const userId = useSearchParams().get('user') ?? '';
  const q = useAdminOverview();
  return (
    <Card>
      <CardHeader title="What people did" description="Sign-ins, actions, contacts, messages and pages opened, newest first." actions={
        <Select aria-label="Person" className="w-56" value={userId} onChange={(e) => router.replace(e.target.value ? `${pathname}?user=${e.target.value}` : pathname)}>
          <option value="">Choose a person…</option>
          {q.data?.team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
        </Select>
      } />
      <div className="p-5">
        {userId ? <ActivityFeed userId={userId} /> : (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted">
            <Users className="h-5 w-5" />
            Choose a person above. For security events across the whole company, open the <a href={mainAppUrl('/audit-logs')} className="text-brand-600 hover:underline">audit logs</a>.
          </div>
        )}
      </div>
    </Card>
  );
}

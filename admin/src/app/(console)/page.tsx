'use client';
import { useState } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { Select } from '@/components/ui';
import { useAdminOverview } from '@/features/admin/lib/hooks';
import { OverviewStats } from '@/features/admin/components/overview-stats';
import { TeamTable } from '@/features/admin/components/team-table';
import { PersonPanel } from '@/features/admin/components/person-panel';

export default function OverviewPage() {
  const [days, setDays] = useState(7);
  const [personId, setPersonId] = useState<string | null>(null);
  const q = useAdminOverview(days);
  const team = q.data?.team ?? [];
  const person = team.find((u) => u.id === personId) ?? null;
  return (
    <>
      <PageHeader
        title="Overview & team"
        description="What everyone is working on and what they have done. Click a name to open everything that person did, their login and controls."
        actions={<Select aria-label="Period" className="w-40" value={String(days)} onChange={(e) => setDays(Number(e.target.value))}>
          <option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
        </Select>}
      />
      <OverviewStats data={q.data} />
      <TeamTable team={q.data?.team} days={days} loading={q.isFetching} error={q.error} onRetry={q.refetch} onOpen={setPersonId} />
      {person && <PersonPanel person={person} team={team} onClose={() => setPersonId(null)} />}
      <p className="mt-6 text-xs text-muted">Every control action here is recorded in the audit log.</p>
    </>
  );
}

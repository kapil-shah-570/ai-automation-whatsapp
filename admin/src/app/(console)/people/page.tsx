'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Activity, Building2, Clock, Users, Wifi } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { StatCard } from '@/components/shared/stat-card';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Card, Select, StatusBadge, Tabs } from '@/components/ui';
import { formatNumber, timeAgo, titleCase } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';
import { useDataInventory, usePlatform, usePresence } from '@/features/admin/lib/hooks';
import { hours } from '@/features/admin/lib/labels';
import type { DataPerson, PresencePerson } from '@/features/admin/lib/types';
import { OnlineDot } from './_components/online-dot';

export default function PeoplePage() {
  const isSuper = useAuthStore((s) => s.me?.user.role === 'super_admin');
  const [days, setDays] = useState(30);
  const [tab, setTab] = useState('working');
  const presence = usePresence(days);
  const data = useDataInventory();
  const platform = usePlatform(isSuper);
  const p = presence.data;
  const maxActive = Math.max(1, ...(p?.daily.map((d) => d.activeUsers) ?? [1]));

  const workCols: Column<PresencePerson>[] = [
    { key: 'name', header: 'Person', cell: (u) => <div className="flex items-center gap-2"><OnlineDot on={u.online} /><div><Link className="font-medium hover:underline" href={`/users/${u.id}`}>{u.fullName}</Link><p className="text-xs text-muted">{u.email}</p></div></div> },
    { key: 'role', header: 'Role', cell: (u) => <div className="space-y-1"><Badge tone="blue">{titleCase(u.role)}</Badge>{u.status !== 'active' && <StatusBadge status={u.status} />}</div> },
    { key: 'seen', header: 'Last seen', cell: (u) => <span className="whitespace-nowrap text-sm">{u.online ? <span className="font-medium text-green-600">Online now</span> : u.lastSeenAt ? timeAgo(u.lastSeenAt) : 'Never'}</span> },
    { key: 'today', header: 'Time today', cell: (u) => <span className="tabular-nums">{u.minutesToday ? hours(u.minutesToday) : '—'}</span> },
    { key: 'days', header: `Days active (${days}d)`, cell: (u) => <span className="tabular-nums">{u.activeDays}</span> },
    { key: 'total', header: `Time (${days}d)`, cell: (u) => <span className="tabular-nums">{u.minutes ? hours(u.minutes) : '—'}</span> },
    { key: 'see', header: '', className: 'text-right', cell: (u) => <Link className="text-sm text-brand-600 hover:underline" href={`/users/${u.id}`}>What they did</Link> },
  ];
  const n = (v: number, href?: string) => (v ? (href ? <Link className="tabular-nums hover:underline" href={href}>{formatNumber(v)}</Link> : <span className="tabular-nums">{formatNumber(v)}</span>) : <span className="text-muted">0</span>);
  const dataCols: Column<DataPerson>[] = [
    { key: 'name', header: 'Person', cell: (u) => <div><Link className="font-medium hover:underline" href={`/users/${u.id}`}>{u.fullName}</Link><p className="text-xs text-muted">{titleCase(u.role)}</p></div> },
    { key: 'created', header: 'Contacts created', cell: (u) => <div>{n(u.contactsCreated)}{u.contactsFromImports > 0 && <p className="text-xs text-muted">{formatNumber(u.contactsFromImports)} from files</p>}</div> },
    { key: 'owned', header: 'Contacts they own', cell: (u) => n(u.contactsOwned) },
    { key: 'searches', header: 'Lead searches', cell: (u) => <div>{n(u.leadSearches, `/leads?userId=${u.id}`)}{u.lastLeadSearchAt && <p className="text-xs text-muted">last {timeAgo(u.lastLeadSearchAt)}</p>}</div> },
    { key: 'found', header: 'Leads found', cell: (u) => n(u.leadsFound) },
    { key: 'added', header: 'Leads → contacts', cell: (u) => n(u.leadsAdded) },
    { key: 'bulk', header: 'Bulk sends', cell: (u) => n(u.bulkSends, `/sends?userId=${u.id}`) },
    { key: 'imports', header: 'File imports', cell: (u) => n(u.fileImports) },
  ];

  return (
    <>
      <PageHeader title="People & data" description="How many people are working right now, how much time each spends, and exactly what each person owns and has made. Nothing is mixed: every row is one person's own work." />

      {isSuper && platform.data && (
        <Card className="mb-6 p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold"><Building2 className="h-4 w-4" /> Whole platform</h2>
          <div className="grid gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
            {([['Organizations', platform.data.totals.organizations], ['Users', platform.data.totals.users], ['Active accounts', platform.data.totals.activeAccounts], ['Online now', platform.data.totals.onlineNow], ['Active last 24 h', platform.data.totals.activeLast24h], ['Active last 7 days', platform.data.totals.activeLast7d]] as const).map(([l, v]) => (
              <div key={l} className="rounded-lg bg-surface-2 p-3"><p className="text-xs text-muted">{l}</p><p className="text-xl font-semibold tabular-nums">{formatNumber(v)}</p></div>
            ))}
          </div>
          <div className="mt-3 max-h-60 overflow-auto rounded-lg border border-default">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-surface-2 text-xs text-muted"><tr><th className="px-3 py-2">Organization</th><th className="px-3 py-2">Users</th><th className="px-3 py-2">Online</th><th className="px-3 py-2">Last activity</th></tr></thead>
              <tbody>{platform.data.organizations.map((o) => <tr key={o.id} className="border-t border-default"><td className="px-3 py-2">{o.name}</td><td className="px-3 py-2 tabular-nums">{o.users}</td><td className="px-3 py-2 tabular-nums">{o.online}</td><td className="px-3 py-2 text-muted">{o.lastSeenAt ? timeAgo(o.lastSeenAt) : 'never'}</td></tr>)}</tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Online now" icon={<Wifi className="h-4 w-4" />} value={p?.totals.onlineNow} hint="used the app in the last 5 minutes" />
        <StatCard label="Working today" icon={<Activity className="h-4 w-4" />} value={p?.totals.activeToday} hint={p && `${p.totals.activeThisWeek} this week`} />
        <StatCard label="Team members" icon={<Users className="h-4 w-4" />} value={p?.totals.users} hint={p && `${p.totals.activeAccounts} active · ${p.totals.disabled} disabled · ${p.totals.neverSignedIn} never signed in`} />
        <StatCard label={`Time worked (${days}d)`} icon={<Clock className="h-4 w-4" />} value={p ? hours(p.daily.reduce((a, d) => a + d.minutes, 0)) : undefined} hint={p && Object.entries(p.byRole).map(([r, c]) => `${c} ${titleCase(r).toLowerCase()}`).join(' · ')} />
      </div>

      <Card className="mb-6 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">People working per day</h2>
          <Select aria-label="Period" className="w-36" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[7, 30, 90, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}
          </Select>
        </div>
        <div className="flex h-32 items-end gap-0.5" role="img" aria-label="Active people per day">
          {[...(p?.daily ?? [])].reverse().map((d) => (
            <div key={d.date} className="group relative flex-1">
              <div className="rounded-t bg-brand-500/80 transition group-hover:bg-brand-600" style={{ height: `${(d.activeUsers / maxActive) * 120 + (d.activeUsers ? 4 : 1)}px` }} />
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-gray-900 px-2 py-1 text-xs text-white group-hover:block">{d.date}: {d.activeUsers} people · {hours(d.minutes)}</div>
            </div>
          ))}
        </div>
        {p && <p className="mt-2 text-xs text-muted">Days in {p.timezone}. Time is counted in minutes in which someone used the app.</p>}
      </Card>

      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ key: 'working', label: 'Who is working' }, { key: 'data', label: 'Each person’s data' }]} />
      {tab === 'working' && <DataTable columns={workCols} rows={p?.people} rowKey={(u) => u.id} loading={presence.isLoading} error={presence.error} onRetry={() => presence.refetch()} />}
      {tab === 'data' && (
        <>
          {data.data && (
            <p className="mb-3 text-sm text-muted">
              {formatNumber(data.data.totals.contacts)} contacts in total ({formatNumber(data.data.totals.unassignedContacts)} not owned by anyone) · {formatNumber(data.data.totals.leadSearches)} lead searches found {formatNumber(data.data.totals.leadsFound)} businesses, {formatNumber(data.data.totals.leadsAdded)} added to contacts · {formatNumber(data.data.totals.bulkSends)} bulk sends · {formatNumber(data.data.totals.fileImports)} file imports
            </p>
          )}
          <DataTable columns={dataCols} rows={data.data?.people} rowKey={(u) => u.id} loading={data.isLoading} error={data.error} onRetry={() => data.refetch()} />
        </>
      )}
    </>
  );
}

'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MailPlus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { SearchInput } from '@/components/shared/search-input';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, CardHeader, Select, StatusBadge } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDate, timeAgo } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';
import type { Role, User } from '@/types/api';
import { InviteModal } from './_components/invite-modal';
import type { Invitation, RolesInfo } from './_lib/utils';

export default function TeamPage() {
  const can = usePermission();
  const me = useAuthStore((s) => s.me);
  const list = usePagedList<User>('users', '/users');
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<RolesInfo>('/roles') });
  const invites = useQuery({ queryKey: ['invitations'], queryFn: () => api.get<Invitation[]>('/users/invitations'), enabled: can('users:manage') });
  const [inviteOpen, setInviteOpen] = useState(false);
  const label = (r: string) => roles.data?.roles.find((x) => x.key === r)?.label ?? r;

  const update = useMutationToast((v: { id: string; role?: Role; status?: string }) => api.patch(`/users/${v.id}`, { role: v.role, status: v.status }), { success: 'User updated', invalidate: [['users']] });
  const revoke = useMutationToast((id: string) => api.delete(`/users/invitations/${id}`), { success: 'Invitation revoked', invalidate: [['invitations']] });

  const columns: Column<User>[] = [
    { key: 'fullName', header: 'Name', sortable: true, cell: (u) => <div><p className="font-medium">{u.fullName}</p><p className="text-xs text-muted">{u.email}</p></div> },
    {
      key: 'role', header: 'Role', sortable: true,
      cell: (u) => can('users:manage') && u.id !== me?.user.id && roles.data?.assignable.includes(u.role) ? (
        <Select aria-label={`Role for ${u.fullName}`} className="w-48" value={u.role} onChange={(e) => update.mutate({ id: u.id, role: e.target.value as Role })}>
          {roles.data.assignable.map((r) => <option key={r} value={r}>{label(r)}</option>)}
        </Select>
      ) : <Badge tone="blue">{label(u.role)}</Badge>,
    },
    { key: 'status', header: 'Status', cell: (u) => <StatusBadge status={u.status} /> },
    { key: 'lastLoginAt', header: 'Last login', cell: (u) => <span className="text-muted">{timeAgo(u.lastLoginAt)}</span> },
    {
      key: 'actions', header: '', className: 'text-right',
      cell: (u) => can('users:manage') && u.id !== me?.user.id ? (
        <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: u.id, status: u.status === 'active' ? 'disabled' : 'active' })}>{u.status === 'active' ? 'Disable' : 'Enable'}</Button>
      ) : null,
    },
  ];

  return (
    <RequirePermission permission="users:read">
      <PageHeader title="Team" description="Manage employees, roles, and invitations." actions={can('users:manage') && <Button onClick={() => setInviteOpen(true)}><MailPlus className="h-4 w-4" /> Invite</Button>} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-default p-4">
          <SearchInput value={String(list.params.search ?? '')} onChange={(search) => list.set({ search })} placeholder="Search name or email" />
          <Select className="w-48" aria-label="Filter by role" value={String(list.params.role ?? '')} onChange={(e) => list.set({ role: e.target.value })}>
            <option value="">All roles</option>
            {roles.data?.roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </Select>
        </div>
        <DataTable columns={columns} rows={list.rows} rowKey={(u) => u.id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} sort={list.params.sort as string} onSortChange={(sort) => list.set({ sort })} />
      </Card>

      {can('users:manage') && !!invites.data?.length && (
        <Card className="mt-6">
          <CardHeader title="Pending invitations" />
          <ul className="divide-y divide-[var(--border)]">
            {invites.data.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <div><p className="font-medium">{i.email}</p><p className="text-xs text-muted">{label(i.role)} · expires {formatDate(i.expiresAt)}</p></div>
                <Button size="sm" variant="ghost" onClick={() => revoke.mutate(i.id)} aria-label={`Revoke invitation for ${i.email}`}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <InviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} roles={roles.data} />
    </RequirePermission>
  );
}

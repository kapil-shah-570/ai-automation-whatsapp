'use client';
import { SearchInput } from '@/components/shared/search-input';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, Select, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { timeAgo } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';
import type { Role, User } from '@/types/api';
import { roleLabel, type RolesInfo } from '../_lib/utils';

/** Everyone in the organization, with their role and an on/off switch for the account. */
export function PeopleTab({ roles }: { roles?: RolesInfo }) {
  const can = usePermission();
  const me = useAuthStore((s) => s.me);
  const list = usePagedList<User>('users', '/users');
  const update = useMutationToast((v: { id: string; role?: Role; status?: string }) => api.patch(`/users/${v.id}`, { role: v.role, status: v.status }), { success: 'User updated', invalidate: [['users']] });

  const columns: Column<User>[] = [
    { key: 'fullName', header: 'Name', sortable: true, cell: (u) => <div><p className="font-medium">{u.fullName}</p><p className="text-xs text-muted">{u.email}</p></div> },
    {
      key: 'role', header: 'Role', sortable: true,
      cell: (u) => can('users:manage') && u.id !== me?.user.id && roles?.assignable.includes(u.role) ? (
        <Select aria-label={`Role for ${u.fullName}`} className="w-48" value={u.role} onChange={(e) => update.mutate({ id: u.id, role: e.target.value as Role })}>
          {roles.assignable.map((r) => <option key={r} value={r}>{roleLabel(roles, r)}</option>)}
        </Select>
      ) : <Badge tone="blue">{roleLabel(roles, u.role)}</Badge>,
    },
    { key: 'status', header: 'Status', cell: (u) => <StatusBadge status={u.status} /> },
    { key: 'lastLoginAt', header: 'Last login', cell: (u) => <span className="text-muted">{timeAgo(u.lastLoginAt)}</span> },
    {
      key: 'actions', header: '', className: 'text-right',
      cell: (u) => can('users:manage') && u.id !== me?.user.id && ['active', 'disabled'].includes(u.status) ? (
        <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: u.id, status: u.status === 'active' ? 'disabled' : 'active' })}>{u.status === 'active' ? 'Disable' : 'Enable'}</Button>
      ) : null,
    },
  ];

  return (
    <Card>
      <div className="flex flex-wrap gap-3 border-b border-default p-4 max-sm:[&>select]:w-[calc(50%-0.375rem)]">
        <SearchInput value={String(list.params.search ?? '')} onChange={(search) => list.set({ search })} placeholder="Search name or email" />
        <Select className="w-48" aria-label="Filter by role" value={String(list.params.role ?? '')} onChange={(e) => list.set({ role: e.target.value })}>
          <option value="">All roles</option>
          {roles?.roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
        </Select>
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(u) => u.id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} sort={list.params.sort as string} onSortChange={(sort) => list.set({ sort })} />
    </Card>
  );
}

'use client';
import { useState } from 'react';
import { ArrowRightLeft, LogOut, Power } from 'lucide-react';
import { Badge, Button, Checkbox, Modal, Select, StatusBadge, Tabs } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { timeAgo } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';
import type { Role } from '@/types/api';
import { useRoles } from '../lib/hooks';
import type { TeamMember } from '../lib/types';
import { ActivityFeed } from './activity-feed';
import { UserUsage } from './user-usage';

const INVALIDATE = [['admin-overview'], ['users'], ['tasks']];

/** One team member: what they did (timeline) and the admin controls for them. */
export const PersonPanel = ({ person, team, onClose }: { person: TeamMember | null; team: TeamMember[]; onClose: () => void }) => {
  const me = useAuthStore((s) => s.me);
  const roles = useRoles();
  const [tab, setTab] = useState('activity');
  const [toUser, setToUser] = useState('');
  const [what, setWhat] = useState({ tasks: true, conversations: true, contacts: false });

  const update = useMutationToast((v: { role?: Role; status?: string }) => api.patch(`/users/${person!.id}`, v), { success: 'User updated', invalidate: INVALIDATE });
  const signOut = useMutationToast(() => api.post<{ sessionsEnded: number }>(`/admin/users/${person!.id}/sign-out`), { success: 'Signed out of all devices', invalidate: INVALIDATE });
  const handOver = useMutationToast(() => api.post<{ tasks: number; conversations: number; contacts: number }>(`/admin/users/${person!.id}/hand-over`, { toUserId: toUser, ...what }), {
    success: (r) => `Moved ${r.tasks} tasks, ${r.conversations} conversations, ${r.contacts} contacts`, invalidate: INVALIDATE, onSuccess: () => setToUser(''),
  });

  if (!person) return null;
  const isMe = person.id === me?.user.id;
  const canEdit = !isMe && !!roles.data?.assignable.includes(person.role);
  const label = (r: string) => roles.data?.roles.find((x) => x.key === r)?.label ?? r;
  const others = team.filter((u) => u.id !== person.id && u.status === 'active');

  return (
    <Modal open onClose={onClose} size="lg" title={person.fullName} description={`${person.email} · last active ${timeAgo(person.lastActiveAt)}`}>
      <div className="mb-4 flex flex-wrap gap-2">
        <Badge tone="blue">{label(person.role)}</Badge><StatusBadge status={person.status} />
        <Badge tone={person.working.overdueTasks ? 'red' : 'gray'}>{person.working.openTasks} open tasks · {person.working.overdueTasks} overdue</Badge>
        <Badge>{person.working.openConversations} open chats</Badge>
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ key: 'activity', label: 'What they did' }, { key: 'sending', label: 'Sending' }, { key: 'controls', label: 'Controls' }]} />

      {tab === 'activity' && <ActivityFeed userId={person.id} />}
      {tab === 'sending' && <UserUsage userId={person.id} />}

      {tab === 'controls' && (
        <div className="space-y-6 text-sm">
          {!canEdit && <p className="rounded-lg bg-surface-2 p-3 text-muted">{isMe ? 'These controls are not available for your own account.' : 'Your role cannot manage this person.'}</p>}
          <section>
            <h3 className="mb-2 font-medium">Role</h3>
            <Select aria-label="Role" className="w-64" disabled={!canEdit} value={person.role} onChange={(e) => update.mutate({ role: e.target.value as Role })}>
              {(roles.data?.assignable.includes(person.role) ? roles.data.assignable : [person.role]).map((r) => <option key={r} value={r}>{label(r)}</option>)}
            </Select>
            <p className="mt-1 text-xs text-muted">Changes what they can see and do, immediately.</p>
          </section>

          <section>
            <h3 className="mb-2 font-medium">Access</h3>
            <div className="flex flex-wrap gap-2">
              <Button variant={person.status === 'active' ? 'danger' : 'primary'} size="sm" disabled={!canEdit} loading={update.isPending} onClick={() => update.mutate({ status: person.status === 'active' ? 'disabled' : 'active' })}>
                <Power className="h-4 w-4" /> {person.status === 'active' ? 'Disable account' : 'Enable account'}
              </Button>
              <Button variant="outline" size="sm" disabled={!canEdit} loading={signOut.isPending} onClick={() => signOut.mutate(undefined)}><LogOut className="h-4 w-4" /> Sign out of all devices</Button>
            </div>
            <p className="mt-1 text-xs text-muted">Disabling blocks login at once. Hand over their work first so customers are not left waiting.</p>
          </section>

          <section>
            <h3 className="mb-2 font-medium">Hand over work</h3>
            <div className="flex flex-wrap items-center gap-3">
              <Select aria-label="Give the work to" className="w-64" value={toUser} onChange={(e) => setToUser(e.target.value)}>
                <option value="">Give to…</option>
                {others.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
              </Select>
              <Checkbox label={`Open tasks (${person.working.openTasks})`} checked={what.tasks} onChange={(e) => setWhat({ ...what, tasks: e.target.checked })} />
              <Checkbox label={`Open chats (${person.working.openConversations})`} checked={what.conversations} onChange={(e) => setWhat({ ...what, conversations: e.target.checked })} />
              <Checkbox label={`Contacts they own (${person.working.contacts})`} checked={what.contacts} onChange={(e) => setWhat({ ...what, contacts: e.target.checked })} />
            </div>
            <Button className="mt-3" size="sm" disabled={!toUser || !(what.tasks || what.conversations || what.contacts)} loading={handOver.isPending} onClick={() => handOver.mutate(undefined)}>
              <ArrowRightLeft className="h-4 w-4" /> Move work
            </Button>
          </section>
        </div>
      )}
    </Modal>
  );
};

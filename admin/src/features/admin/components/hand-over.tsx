'use client';
import { useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { Button, Checkbox, Select } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { TeamMember } from '../lib/types';

/** Moves a person's open tasks, chats and contacts to a colleague. */
export const HandOver = ({ person, team }: { person: TeamMember; team: TeamMember[] }) => {
  const [toUser, setToUser] = useState('');
  const [what, setWhat] = useState({ tasks: true, conversations: true, contacts: false });
  const others = team.filter((u) => u.id !== person.id && u.status === 'active');
  const handOver = useMutationToast(() => api.post<{ tasks: number; conversations: number; contacts: number }>(`/admin/users/${person.id}/hand-over`, { toUserId: toUser, ...what }), {
    success: (r) => `Moved ${r.tasks} tasks, ${r.conversations} conversations, ${r.contacts} contacts`, invalidate: [['admin-overview'], ['users'], ['tasks']], onSuccess: () => setToUser(''),
  });
  return (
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
  );
};

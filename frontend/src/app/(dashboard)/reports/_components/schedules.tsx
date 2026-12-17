'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Checkbox, ConfirmDialog, EmptyState, Field, Input, Modal, Select, Switch } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatDateTime, titleCase } from '@/lib/utils';
import type { ReportType, ScheduledReport, User } from '@/types/api';

export const Schedules = ({ types }: { types: ReportType[] }) => {
  const q = useQuery({ queryKey: ['report-schedules'], queryFn: () => api.get<ScheduledReport[]>('/reports/schedules') });
  const users = useQuery({ queryKey: ['report-users'], queryFn: () => api.list<User>('/users?limit=100') });
  const [open, setOpen] = useState(false);
  const [del, setDel] = useState<ScheduledReport | null>(null);
  const [form, setForm] = useState({ name: '', type: 'customers', frequency: 'weekly', hour: 8, recipients: [] as string[] });
  const inv = [['report-schedules']];
  const create = useMutationToast(() => api.post('/reports/schedules', form), { success: 'Report scheduled', invalidate: inv, onSuccess: () => setOpen(false) });
  const toggle = useMutationToast((s: ScheduledReport) => api.patch(`/reports/schedules/${s._id}`, { active: !s.active }), { invalidate: inv });
  const remove = useMutationToast((id: string) => api.delete(`/reports/schedules/${id}`), { success: 'Schedule deleted', invalidate: inv, onSuccess: () => setDel(null) });
  return (
    <Card>
      <CardHeader title="Scheduled reports" description="Generated automatically; recipients get a notification with a sign-in link (no data in the email)." actions={<Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Schedule</Button>} />
      {q.data?.length ? (
        <ul className="divide-y divide-default">
          {q.data.map((s) => (
            <li key={s._id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
              <CalendarClock className="h-4 w-4 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{s.name} <span className="text-xs text-muted">· {titleCase(s.type)} · {s.frequency} at {s.hour}:00</span></p>
                <p className="text-xs text-muted">To {s.recipients.map((r) => r.fullName).join(', ')} · next {formatDateTime(s.nextRunAt)}{s.lastRunAt ? ` · last ${formatDateTime(s.lastRunAt)}` : ''}</p>
              </div>
              <Switch checked={s.active} onChange={() => toggle.mutate(s)} label={s.active ? 'Active' : 'Paused'} />
              <Button variant="ghost" size="icon" aria-label="Delete schedule" onClick={() => setDel(s)}><Trash2 className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      ) : <CardBody><EmptyState title="No scheduled reports" description="Send a weekly customer or campaign report to your team." /></CardBody>}
      <Modal open={open} onClose={() => setOpen(false)} title="Schedule a report"
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={() => create.mutate(undefined)} loading={create.isPending} disabled={!form.name.trim() || !form.recipients.length}>Save</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required className="sm:col-span-2"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Weekly campaign results" /></Field>
          <Field label="Report"><Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{types.filter((t) => t.allowed).map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}</Select></Field>
          <Field label="Frequency" hint="Weekly runs Mondays, monthly on the 1st."><Select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })}>{['daily', 'weekly', 'monthly'].map((f) => <option key={f} value={f}>{titleCase(f)}</option>)}</Select></Field>
          <Field label="Hour (organization time)"><Select value={form.hour} onChange={(e) => setForm({ ...form, hour: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}</Select></Field>
          <Field label="Recipients" required className="sm:col-span-2">
            <div className="flex max-h-40 flex-col gap-2 overflow-y-auto">
              {users.data?.data.filter((u) => u.status === 'active').map((u) => <Checkbox key={u.id} label={`${u.fullName} (${u.email})`} checked={form.recipients.includes(u.id)} onChange={(e) => setForm({ ...form, recipients: e.target.checked ? [...form.recipients, u.id] : form.recipients.filter((x) => x !== u.id) })} />)}
            </div>
          </Field>
        </div>
      </Modal>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del._id)} loading={remove.isPending} danger title="Delete schedule?" message={`"${del?.name}" will stop running. Generated files are kept until they expire.`} confirmLabel="Delete" />
    </Card>
  );
};

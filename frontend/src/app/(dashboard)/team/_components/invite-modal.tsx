'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { toast } from '@/stores/toast-store';
import type { Role } from '@/types/api';
import type { Invitation, RolesInfo } from '../_lib/utils';

export function InviteModal({ open, onClose, roles }: { open: boolean; onClose: () => void; roles?: RolesInfo }) {
  const { register, handleSubmit, reset } = useForm<{ email: string; role: Role }>({ defaultValues: { role: 'employee' } });
  const [link, setLink] = useState<string | null>(null);
  const invite = useMutationToast((v: { email: string; role: Role }) => api.post<Invitation>('/users/invitations', v), {
    invalidate: [['invitations']],
    onSuccess: (d) => {
      if (d.emailDelivered) { toast.success('Invitation sent', d.email); close(); }
      else setLink(d.inviteLink ?? null);
    },
  });
  const close = () => { reset(); setLink(null); onClose(); };
  return (
    <Modal open={open} onClose={close} title="Invite a team member" footer={!link && <><Button variant="outline" onClick={close}>Cancel</Button><Button form="invite-form" type="submit" loading={invite.isPending}>Send invite</Button></>}>
      {link ? (
        <div className="space-y-2 text-sm">
          <p>The invitation was created, but system email (SMTP) is not configured, so it was not emailed. Share this one-time link securely:</p>
          <Input readOnly value={link} onFocus={(e) => e.target.select()} />
          <Button size="sm" onClick={() => { navigator.clipboard.writeText(link); toast.success('Link copied'); }}>Copy link</Button>
        </div>
      ) : (
        <form id="invite-form" className="space-y-4" onSubmit={handleSubmit((v) => invite.mutate(v))}>
          <Field label="Email" required><Input type="email" required {...register('email')} /></Field>
          <Field label="Role">
            <Select {...register('role')}>{roles?.assignable.map((r) => <option key={r} value={r}>{roles.roles.find((x) => x.key === r)?.label}</option>)}</Select>
          </Field>
        </form>
      )}
    </Modal>
  );
}

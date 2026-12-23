'use client';
import { useState } from 'react';
import { Mail, Phone } from 'lucide-react';
import { Badge, Button, Field, Modal, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatDateTime } from '@/lib/utils';
import { STATUS_LABEL, STATUS_TONE, TOPIC_LABEL } from '../_lib/labels';
import type { ContactMessage, ContactStatus } from '../_lib/types';

/** Full message with reply links, a private note and status buttons. */
export function MessageModal({ message, onClose }: { message: ContactMessage; onClose: () => void }) {
  const [note, setNote] = useState(message.note ?? '');
  const save = useMutationToast((body: { status?: ContactStatus; note?: string }) => api.patch(`/website/messages/${message._id}`, body), { success: 'Saved', invalidate: [['website-messages']] });
  const setStatus = (status: ContactStatus) => save.mutate({ status, note }, { onSuccess: onClose });
  const subject = encodeURIComponent(`Re: your message to us (${TOPIC_LABEL[message.topic]})`);

  return (
    <Modal open onClose={onClose} size="lg" title={message.name} description={`${TOPIC_LABEL[message.topic]} · ${formatDateTime(message.createdAt)}`}
      footer={<>
        <Button variant="outline" loading={save.isPending} onClick={() => save.mutate({ note })}>Save note</Button>
        {message.status !== 'closed' && <Button variant="outline" onClick={() => setStatus('closed')}>Close</Button>}
        {message.status !== 'replied' && <Button onClick={() => setStatus('replied')}>Mark as replied</Button>}
      </>}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={STATUS_TONE[message.status]}>{STATUS_LABEL[message.status]}</Badge>
          {message.company && <span className="text-muted">{message.company}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`mailto:${message.email}?subject=${subject}`} className="inline-flex items-center gap-2 rounded-lg border border-default px-3 py-1.5 text-sm hover:bg-surface-2"><Mail className="h-4 w-4" /> {message.email}</a>
          {message.phone && <a href={`tel:${message.phone.replace(/\s+/g, '')}`} className="inline-flex items-center gap-2 rounded-lg border border-default px-3 py-1.5 text-sm hover:bg-surface-2"><Phone className="h-4 w-4" /> {message.phone}</a>}
        </div>
        <p className="whitespace-pre-wrap rounded-lg bg-surface-2 p-4 text-sm leading-relaxed">{message.message}</p>
        <Field label="Private note"><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Only admins see this." /></Field>
      </div>
    </Modal>
  );
}

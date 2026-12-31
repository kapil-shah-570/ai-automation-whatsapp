'use client';
import { useState } from 'react';
import { Button, Checkbox, Modal } from '@/components/ui';

interface Props {
  open: boolean; onClose: () => void; loading?: boolean;
  /** What is being deleted, e.g. "3 sends" or "all WhatsApp promotions". */
  what: string;
  onConfirm: (withMessages: boolean) => void;
}

/** Confirms deleting sends, optionally with their messages. */
export function DeleteSendsDialog({ open, onClose, loading, what, onConfirm }: Props) {
  const [withMessages, setWithMessages] = useState(false);
  return (
    <Modal open={open} onClose={onClose} size="sm" title={`Delete ${what}?`} footer={<>
      <Button variant="outline" onClick={onClose}>Cancel</Button>
      <Button variant="danger" loading={loading} onClick={() => onConfirm(withMessages)}>Delete</Button>
    </>}>
      <div className="space-y-3 text-sm">
        <p>Anything still sending is stopped first. This cannot be undone. Messages already delivered stay on people&apos;s phones.</p>
        <Checkbox checked={withMessages} onChange={(e) => setWithMessages(e.target.checked)} label="Also delete these messages from contacts' chat history and reports" />
        {withMessages
          ? <p className="text-xs text-red-600">These messages are erased for good. They will be missing from chats, history and reports.</p>
          : <p className="text-xs text-muted">The messages stay saved in each contact&apos;s chat history, no longer linked to a send.</p>}
      </div>
    </Modal>
  );
}

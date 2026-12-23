import { Rocket } from 'lucide-react';
import { Button, Field, Input, Modal } from '@/components/ui';

/** Publish the draft as the live version, with an optional note. */
export function PublishModal({ open, onClose, note, setNote, publishing, onPublish, active }: { open: boolean; onClose: () => void; note: string; setNote: (n: string) => void; publishing: boolean; onPublish: () => void; active: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title="Publish workflow" description="Validates the draft and makes it the live version. In-progress runs keep their version."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={onPublish} loading={publishing}><Rocket className="h-4 w-4" /> Publish</Button></>}>
      <Field label="Version note (optional)"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed?" /></Field>
      {!active && <p className="mt-3 text-sm text-muted">After publishing, activate the workflow to start listening for triggers.</p>}
    </Modal>
  );
}

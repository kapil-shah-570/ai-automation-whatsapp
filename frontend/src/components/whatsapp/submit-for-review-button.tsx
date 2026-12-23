'use client';
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button, Field, Input, Modal } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { WaTemplate } from '@/types/api';

/** Sends an instant template to WhatsApp for review, so once approved it reaches anyone, any time. */
export function SubmitForReviewButton({ t, size = 'sm', onDone }: { t: WaTemplate; size?: 'sm' | 'md'; onDone?: (t: WaTemplate) => void }) {
  const [open, setOpen] = useState(false);
  const [examples, setExamples] = useState<string[]>(() => Array(t.bodyVariableCount).fill(''));
  const submit = useMutationToast(() => api.post<WaTemplate>(`/whatsapp/templates/${t._id}/submit`, { examples: examples.filter((e) => e.trim()) }), {
    success: 'Sent to WhatsApp for review, usually within minutes. The status updates on its own.',
    invalidate: [['wa-templates']],
    onSuccess: (d) => { setOpen(false); onDone?.(d); },
  });
  return (
    <>
      <Button size={size} variant="outline" onClick={() => setOpen(true)}><ShieldCheck className="h-4 w-4" /> Send to WhatsApp for review</Button>
      <Modal open={open} onClose={() => setOpen(false)} size="sm" title={`Send “${t.name}” for review?`} footer={<>
        <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
        <Button loading={submit.isPending} disabled={examples.some((e) => !e.trim())} onClick={() => submit.mutate(undefined)}>Send for review</Button>
      </>}>
        <div className="space-y-3 text-sm">
          <p>WhatsApp checks it, usually within minutes. Once approved it reaches <b>anyone, any time</b>, not only people who messaged you in the last 24 hours. While it is checked it shows as Pending.</p>
          {examples.map((v, i) => (
            <Field key={i} label={`Example for {{${i + 1}}}`} hint="A realistic value, like a name. Only the reviewers see it.">
              <Input value={v} onChange={(e) => setExamples(examples.map((x, j) => (j === i ? e.target.value : x)))} />
            </Field>
          ))}
        </div>
      </Modal>
    </>
  );
}

'use client';
import { useMemo, useState } from 'react';
import { Button, Field, Modal, Select, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { MODE_LABEL, type AnswerMode } from '../_lib/types';
import { parseLines } from '../_lib/parse-lines';

/** Paste many questions and answers at once. */
export function BulkModal({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<AnswerMode>('exact');
  const rows = useMemo(() => parseLines(text), [text]);
  const save = useMutationToast(() => api.post<{ added: number; updated: number; skipped: number }>('/trained-answers/bulk', { items: rows.slice(0, 500), mode }), {
    success: (r) => `${r.added} added, ${r.updated} updated${r.skipped ? `, ${r.skipped} skipped` : ''}`, invalidate: [['trained-answers'], ['trained-state']], onSuccess: onClose,
  });
  return (
    <Modal open onClose={onClose} size="lg" title="Add many questions at once" description="One per line: question | answer. You can also paste two columns copied from Excel or Google Sheets."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!rows.length} loading={save.isPending} onClick={() => save.mutate(undefined)}>Add {rows.length || ''}</Button></>}>
      <div className="space-y-4">
        <Textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={'What are your opening hours? | 9am to 6pm, Sunday to Friday.\nDo you deliver? | Yes, inside the valley within 24 hours.\nWhere are you located? | Thamel, Kathmandu, next to the main chowk.'} />
        <div className="flex items-end justify-between gap-4">
          <Field label="How to reply" className="w-56">
            <Select value={mode} onChange={(e) => setMode(e.target.value as AnswerMode)}>{(['exact', 'ai'] as const).map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</Select>
          </Field>
          <p className="text-sm text-muted">{rows.length} question{rows.length === 1 ? '' : 's'} found{rows.length > 500 ? ' (first 500 are added)' : ''}. A question you already have gets the new answer.</p>
        </div>
      </div>
    </Modal>
  );
}

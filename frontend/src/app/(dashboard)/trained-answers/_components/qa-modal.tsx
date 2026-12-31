'use client';
import { useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { Button, Checkbox, Field, Input, Modal, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api, errorMessage } from '@/lib/api-client';
import { toast } from '@/stores/toast-store';
import { cn } from '@/lib/utils';
import { MODE_HINT, MODE_LABEL, type AnswerChannel, type QaDraft, type TrainedAnswer } from '../_lib/types';

const EMPTY: QaDraft = { question: '', variations: [], answer: '', mode: 'exact', channels: ['whatsapp', 'email'], keywords: [] };

/** Add or edit one question and its answer. `onSave` lets the suggestions tab reuse the same form. */
export function QaModal({ initial, editing, title, saveLabel, addMore, onClose, onSave }: {
  initial?: Partial<QaDraft>; editing?: TrainedAnswer; title?: string; saveLabel?: string; /** Offer to add another question right after this one. */ addMore?: boolean; onClose: () => void; onSave?: (d: QaDraft) => Promise<unknown>;
}) {
  const [d, setD] = useState<QaDraft>({ ...EMPTY, ...(editing ? { question: editing.question, variations: editing.variations, answer: editing.answer, mode: editing.mode, channels: editing.channels, keywords: editing.keywords, category: editing.category } : {}), ...initial });
  const [newVar, setNewVar] = useState('');
  const [aiBusy, setAiBusy] = useState<'variations' | 'answer' | null>(null);
  const [note, setNote] = useState<string>();
  const another = useRef(false);
  const questionBox = useRef<HTMLInputElement>(null);
  const set = (p: Partial<QaDraft>) => setD((x) => ({ ...x, ...p }));
  const addVar = (v: string) => { const t = v.trim(); if (t && !d.variations.some((x) => x.toLowerCase() === t.toLowerCase())) set({ variations: [...d.variations, t].slice(0, 30) }); };

  const save = useMutationToast((x: QaDraft) => onSave ? onSave(x) : editing ? api.patch(`/trained-answers/${editing._id}`, x) : api.post('/trained-answers', x), {
    success: editing ? 'Saved' : 'Added. Auto-replies use it right away.', invalidate: [['trained-answers'], ['trained-state'], ['trained-suggestions']],
    onSuccess: () => { if (!another.current) return onClose(); setD((x) => ({ ...EMPTY, mode: x.mode, channels: x.channels, category: x.category })); setNewVar(''); setNote(undefined); questionBox.current?.focus(); },
  });
  const submit = (more: boolean) => { another.current = more; save.mutate({ ...d, keywords: d.keywords.filter(Boolean) }); };

  const genVariations = async () => {
    setAiBusy('variations');
    try {
      const r = await api.post<{ variations: string[] }>('/trained-answers/generate/variations', { question: d.question, answer: d.answer, existing: d.variations });
      set({ variations: [...d.variations, ...r.variations.filter((v) => !d.variations.some((x) => x.toLowerCase() === v.toLowerCase()))].slice(0, 30) });
      if (!r.variations.length) toast.info('No new wordings found');
    } catch (e) { toast.error('Could not generate', errorMessage(e)); } finally { setAiBusy(null); }
  };
  const genAnswer = async () => {
    setAiBusy('answer');
    try {
      const r = await api.post<{ answer: string; enoughInfo: boolean; note?: string }>('/trained-answers/generate/answer', { question: d.question });
      set({ answer: r.answer }); setNote(r.note);
    } catch (e) { toast.error('Could not write an answer', errorMessage(e)); } finally { setAiBusy(null); }
  };
  const toggleChannel = (c: AnswerChannel) => set({ channels: d.channels.includes(c) ? d.channels.filter((x) => x !== c) : [...d.channels, c] });
  const valid = d.question.trim().length >= 2 && d.answer.trim().length > 0 && d.channels.length > 0;

  return (
    <Modal open onClose={onClose} size="lg" title={title ?? (editing ? 'Edit answer' : 'Teach a question and its answer')} description="When a customer asks this question, or something similar, the auto-reply answers with this."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button>{addMore && <Button variant="outline" disabled={!valid || save.isPending} onClick={() => submit(true)}>Add and write another</Button>}<Button disabled={!valid} loading={save.isPending} onClick={() => submit(false)}>{saveLabel ?? (editing ? 'Save' : 'Add')}</Button></>}>
      <div className="space-y-4">
        <Field label="What the customer asks" required>
          <Input ref={questionBox} value={d.question} maxLength={500} placeholder="e.g. What are your opening hours?" onChange={(e) => set({ question: e.target.value })} autoFocus />
        </Field>

        <Field label="Other ways customers ask it" hint="Short forms, typos, other languages. More wordings mean better matching.">
          <div className="flex flex-wrap gap-1.5">
            {d.variations.map((v) => (
              <span key={v} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs">
                {v}<button type="button" aria-label={`Remove ${v}`} onClick={() => set({ variations: d.variations.filter((x) => x !== v) })}><X className="h-3 w-3" /></button>
              </span>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <Input value={newVar} placeholder="Type another way and press Enter" onChange={(e) => setNewVar(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addVar(newVar); setNewVar(''); } }} />
            <Button type="button" variant="outline" disabled={d.question.trim().length < 2} loading={aiBusy === 'variations'} onClick={genVariations}><Sparkles className="h-4 w-4" /> Generate with AI</Button>
          </div>
        </Field>

        <Field label="Answer" required>
          <Textarea rows={5} maxLength={4000} value={d.answer} placeholder="e.g. We are open 9am to 6pm, Sunday to Friday." onChange={(e) => { set({ answer: e.target.value }); setNote(undefined); }} />
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <p className="text-[11px] text-muted">You can use {'{{first_name}}'} for the customer&apos;s name on WhatsApp.</p>
            <Button type="button" size="sm" variant="ghost" disabled={d.question.trim().length < 2} loading={aiBusy === 'answer'} onClick={genAnswer}><Sparkles className="h-3.5 w-3.5" /> Write with AI from my knowledge base</Button>
          </div>
          {note && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{note}</p>}
        </Field>

        <Field label="How to reply">
          <div className="grid gap-2 sm:grid-cols-2">
            {(['exact', 'ai'] as const).map((m) => (
              <button key={m} type="button" onClick={() => set({ mode: m })} className={cn('rounded-lg border p-3 text-left text-sm', d.mode === m ? 'border-primary bg-primary/5' : 'border-border hover:bg-surface-2')}>
                <span className="block font-medium">{MODE_LABEL[m]}</span><span className="block text-xs text-muted">{MODE_HINT[m]}</span>
              </button>
            ))}
          </div>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Use on">
            <div className="flex gap-4 pt-1">
              <Checkbox label="WhatsApp" checked={d.channels.includes('whatsapp')} onChange={() => toggleChannel('whatsapp')} />
              <Checkbox label="Email" checked={d.channels.includes('email')} onChange={() => toggleChannel('email')} />
            </div>
          </Field>
          <Field label="Category (optional)"><Input value={d.category ?? ''} maxLength={60} placeholder="e.g. Rooms, Delivery" onChange={(e) => set({ category: e.target.value })} /></Field>
        </div>
        <Field label="Must contain these words (optional)" hint="Comma separated. When all of them are in a message, this answer is used.">
          <Input value={d.keywords.join(', ')} placeholder="e.g. refund, policy" onChange={(e) => set({ keywords: e.target.value.split(',').map((k) => k.trimStart()).slice(0, 6) })} />
        </Field>
      </div>
    </Modal>
  );
}

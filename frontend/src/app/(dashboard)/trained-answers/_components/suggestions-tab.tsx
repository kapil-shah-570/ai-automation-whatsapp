'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageCircleQuestion, Search } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Spinner } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatDateTime } from '@/lib/utils';
import { QaModal } from './qa-modal';
import type { AnswerSuggestion, QaDraft, TrainingState } from '../_lib/types';

const FROM: Record<AnswerSuggestion['answerFrom'], string> = { team: 'Answer from your team\'s replies', knowledge: 'Answer drafted from your knowledge base', none: 'No answer yet: write one' };

/** Questions found in past chats: what customers ask most, and what the AI had to hand to a person. */
export function SuggestionsTab({ canEdit }: { canEdit: boolean }) {
  const state = useQuery({ queryKey: ['trained-state'], queryFn: () => api.get<TrainingState>('/trained-answers/state') });
  const list = useQuery({ queryKey: ['trained-suggestions'], queryFn: () => api.get<AnswerSuggestion[]>('/trained-answers/suggestions') });
  const [editing, setEditing] = useState<AnswerSuggestion | null>(null);
  const scanning = !!state.data?.scanning;
  const { refetch: refetchState } = state; const { refetch: refetchList } = list;
  useEffect(() => {
    if (!scanning) return;
    const t = setInterval(() => { refetchState(); refetchList(); }, 2500);
    return () => clearInterval(t);
  }, [scanning, refetchState, refetchList]);

  const inv = [['trained-suggestions'], ['trained-state'], ['trained-answers']];
  const scan = useMutationToast(() => api.post('/trained-answers/suggestions/scan'), { success: 'Reading your chats… this takes a minute.', invalidate: [['trained-state']] });
  const dismiss = useMutationToast((id: string) => api.post(`/trained-answers/suggestions/${id}/dismiss`), { success: 'Dismissed', invalidate: inv });
  const quickAccept = useMutationToast((id: string) => api.post(`/trained-answers/suggestions/${id}/accept`, {}), { success: 'Added to your answers', invalidate: inv });

  const s = state.data;
  return (
    <div className="space-y-4">
      <Card><CardBody className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Find what customers ask</p>
          <p className="text-xs text-muted">Reads your WhatsApp and email chats from the last 90 days, groups the same questions, and suggests answers using what your team replied. Nothing is added until you accept it.</p>
          {s?.lastScanAt && !scanning && <p className="mt-1 text-xs text-muted">Last checked {formatDateTime(s.lastScanAt)}: {s.scanned} messages read, {s.found} questions found.</p>}
          {s?.error && <p className="mt-1 text-xs text-red-600">{s.error}</p>}
        </div>
        {canEdit && <Button onClick={() => scan.mutate(undefined)} loading={scan.isPending || scanning}><Search className="h-4 w-4" /> {scanning ? 'Reading chats…' : 'Find questions in my chats'}</Button>}
      </CardBody></Card>

      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : list.isLoading ? <div className="flex justify-center py-10"><Spinner /></div> : !list.data?.length ? (
        <EmptyState icon={<MessageCircleQuestion className="h-8 w-8" />} title={s?.lastScanAt ? 'No new questions to suggest' : 'No suggestions yet'} description={s?.lastScanAt ? 'Every frequent question is already trained, or you dismissed it. Check again after more chats come in.' : 'Click "Find questions in my chats" to see what customers ask most.'} />
      ) : (
        <div className="grid gap-3">
          {list.data.map((x) => (
            <Card key={x._id}><CardBody className="space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{x.question}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <Badge tone="blue">Asked {x.count} time{x.count === 1 ? '' : 's'}</Badge>
                    {x.unanswered > 0 && <Badge tone="yellow">AI could not answer {x.unanswered}×</Badge>}
                  </div>
                </div>
                {canEdit && <div className="flex gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => dismiss.mutate(x._id)}>Dismiss</Button>
                  <Button size="sm" variant="outline" onClick={() => setEditing(x)}>Edit & add</Button>
                  {x.answer && <Button size="sm" loading={quickAccept.isPending && quickAccept.variables === x._id} onClick={() => quickAccept.mutate(x._id)}>Add</Button>}
                </div>}
              </div>
              <div className="rounded-lg bg-surface-2 p-3 text-sm">
                <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted">{FROM[x.answerFrom]}</p>
                <p className="whitespace-pre-wrap">{x.answer || '—'}</p>
              </div>
              {!!x.examples.length && <p className="text-xs text-muted">Customers wrote: {x.examples.slice(0, 3).map((e) => `“${e.text}”`).join(' · ')}</p>}
            </CardBody></Card>
          ))}
        </div>
      )}

      {editing && <QaModal title="Add this question" saveLabel="Add to my answers" initial={{ question: editing.question, variations: editing.variations, answer: editing.answer }} onClose={() => setEditing(null)}
        onSave={(d: QaDraft) => api.post(`/trained-answers/suggestions/${editing._id}/accept`, d)} />}
    </div>
  );
}

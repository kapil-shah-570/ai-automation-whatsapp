'use client';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { AiAnswer } from '@/types/api';

export function AnswerCard({ a }: { a: AiAnswer }) {
  const fb = useMutationToast((rating: 'up' | 'down') => api.post(`/ai/interactions/${a.interactionId}/feedback`, { rating }), { success: 'Thanks for the feedback' });
  return (
    <div className="rounded-lg border border-default bg-surface-2/50 p-3 text-sm">
      <p className="whitespace-pre-wrap">{a.reply}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <Badge tone={a.confidence >= 0.7 ? 'green' : a.confidence >= 0.4 ? 'yellow' : 'red'}>confidence {Math.round(a.confidence * 100)}%</Badge>
        <Badge>{a.intent}</Badge>
        {a.escalate && <Badge tone="yellow">Would escalate: {a.escalationReason}</Badge>}
        <span className="text-muted">{a.latencyMs} ms</span>
        <span className="ml-auto flex gap-1"><Button size="icon" variant="ghost" aria-label="Helpful" onClick={() => fb.mutate('up')}><ThumbsUp className="h-3.5 w-3.5" /></Button><Button size="icon" variant="ghost" aria-label="Not helpful" onClick={() => fb.mutate('down')}><ThumbsDown className="h-3.5 w-3.5" /></Button></span>
      </div>
      {!!a.sources.length && <p className="mt-1 text-[11px] text-muted">Sources: {a.sources.map((s) => `${s.title} (${s.score.toFixed(2)})`).join(' · ')}</p>}
    </div>
  );
}

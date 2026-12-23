'use client';
import { useState } from 'react';
import { Bot, Send, Sparkles } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Input } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatPercent } from '@/lib/utils';
import type { AiAnswer } from '@/types/api';
import { UnderstandingView } from './understanding-view';

export function TryItBox() {
  const [q, setQ] = useState('');
  const [log, setLog] = useState<{ q: string; a: AiAnswer }[]>([]);
  const ask = useMutationToast((question: string) => api.post<AiAnswer>('/ai/assistant/ask', { question }), { onSuccess: (a, question) => { setLog((l) => [{ q: question, a }, ...l].slice(0, 5)); setQ(''); } });
  return (
    <Card className="mt-6">
      <CardHeader title="Try it" description="Ask a question the way a customer would. Nothing is sent to anyone." />
      <CardBody className="space-y-4">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (q.trim()) ask.mutate(q.trim()); }}>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. What time do you open on Saturday?" aria-label="Test question" />
          <Button type="submit" loading={ask.isPending} disabled={!q.trim()}><Send className="h-4 w-4" /> Ask</Button>
        </form>
        {log.map((l, i) => (
          <div key={i} className="space-y-2 rounded-xl border border-default p-4 text-sm">
            <p className="font-medium">{l.q}</p>
            {l.a.analysis && <UnderstandingView analysis={l.a.analysis} />}
            <p className="flex gap-2 whitespace-pre-wrap"><Bot className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />{l.a.reply}</p>
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
              {l.a.escalate ? <Badge tone="yellow">Would go to your team: {l.a.escalationReason}</Badge> : <Badge tone="green"><Sparkles className="mr-1 h-3 w-3" />Would be sent automatically</Badge>}
              <span>Confidence {formatPercent(l.a.confidence)}</span>
              {l.a.sources.length > 0 && <span>· from {l.a.sources.map((s) => s.title).join(', ')}</span>}
            </p>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

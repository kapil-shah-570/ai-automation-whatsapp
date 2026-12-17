'use client';
import { useState } from 'react';
import { Bot, Send } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { AiAnswer } from '@/types/api';
import { AnswerCard } from './answer-card';

export function ChatTab() {
  const [q, setQ] = useState('');
  const [log, setLog] = useState<{ q: string; a: AiAnswer }[]>([]);
  const ask = useMutationToast((question: string) => api.post<AiAnswer>('/ai/assistant/ask', { question }), { onSuccess: (a, question) => { setLog((l) => [...l, { q: question, a }]); setQ(''); } });
  return (
    <Card>
      <CardHeader title="Ask as a customer would" description="Nothing here is sent to customers. Answers use only enabled knowledge sources." />
      <CardBody className="space-y-4">
        {!log.length && <div className="py-8 text-center text-sm text-muted"><Bot className="mx-auto mb-2 h-8 w-8" />Ask a question to see how the AI would answer, its confidence, and whether it would hand over to a human.</div>}
        {log.map((x, i) => <div key={i} className="space-y-2"><div className="ml-auto w-fit max-w-[80%] rounded-lg bg-brand-600 px-3 py-2 text-sm text-white">{x.q}</div><AnswerCard a={x.a} /></div>)}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (q.trim().length > 1) ask.mutate(q.trim()); }}>
          <Textarea rows={1} className="min-h-9" placeholder="e.g. Do you deliver on weekends?" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (q.trim().length > 1) ask.mutate(q.trim()); } }} />
          <Button type="submit" loading={ask.isPending} aria-label="Ask"><Send className="h-4 w-4" /></Button>
        </form>
      </CardBody>
    </Card>
  );
}

'use client';
import { useState } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';

interface EvalResult { passed: number; total: number; results: { question: string; reply: string; confidence: number; escalate: boolean; escalationReason?: string; passed: boolean; missing: string[] }[] }

export function EvaluateTab() {
  const can = usePermission();
  const [text, setText] = useState('What are your opening hours? => 9am\nDo you deliver to Pokhara? =>');
  const run = useMutationToast(() => api.post<EvalResult>('/ai/evaluate', { cases: text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 20).map((l) => { const [question, exp] = l.split('=>'); return { question: question!.trim(), expected: (exp ?? '').split(',').map((x) => x.trim()).filter(Boolean) }; }) }));
  return (
    <Card>
      <CardHeader title="Evaluate answers" description="One test per line: question => expected words (comma-separated, optional). Passes when every expected word appears in the answer, or, with no expected words, when the AI doesn't escalate." />
      <CardBody className="space-y-4">
        <Textarea rows={6} className="font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} />
        <Button onClick={() => run.mutate(undefined)} loading={run.isPending} disabled={!can('knowledge:manage')}>Run evaluation</Button>
        {run.data && <>
          <p className="text-sm font-medium">{run.data.passed} / {run.data.total} passed</p>
          <ul className="space-y-2">{run.data.results.map((r, i) => <li key={i} className="rounded border border-default p-3 text-sm"><div className="mb-1 flex items-center gap-2"><Badge tone={r.passed ? 'green' : 'red'}>{r.passed ? 'Pass' : 'Fail'}</Badge><b>{r.question}</b><span className="text-xs text-muted">{Math.round(r.confidence * 100)}%</span></div><p className="text-muted">{r.reply}</p>{!!r.missing.length && <p className="text-xs text-red-600">Missing: {r.missing.join(', ')}</p>}{r.escalate && <p className="text-xs text-amber-700">Escalates: {r.escalationReason}</p>}</li>)}</ul>
        </>}
      </CardBody>
    </Card>
  );
}

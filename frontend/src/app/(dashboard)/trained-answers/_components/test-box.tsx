'use client';
import { useState } from 'react';
import { Send } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Select, Textarea } from '@/components/ui';
import { api, errorMessage } from '@/lib/api-client';
import type { TestResult } from '../_lib/types';

const ACTION: Record<TestResult['action'], { label: string; tone: 'green' | 'blue' | 'yellow' | 'gray' }> = {
  trained_exact: { label: 'Sends your trained answer', tone: 'green' },
  ai: { label: 'AI writes the reply', tone: 'blue' },
  escalate: { label: 'Goes to your team', tone: 'yellow' },
  no_ai: { label: 'Waits for your team', tone: 'gray' },
};
const METHOD = { words: 'same words', meaning: 'same meaning', keywords: 'required words' };

/** Type a customer message and see what the auto-reply would do. Nothing is sent. */
export function TestBox() {
  const [text, setText] = useState('');
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<TestResult | null>(null);
  const [err, setErr] = useState<string>();
  const run = async () => {
    setBusy(true); setErr(undefined);
    try { setR(await api.post<TestResult>('/trained-answers/test', { text, channel })); } catch (e) { setErr(errorMessage(e)); setR(null); } finally { setBusy(false); }
  };
  return (
    <Card>
      <CardHeader title="Try it" description="Write a message the way a customer would. Nothing is sent to anyone." />
      <CardBody className="space-y-3">
        <Textarea rows={3} value={text} maxLength={2000} placeholder="e.g. hello, how much is a room for 2 nights?" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && text.trim()) run(); }} />
        <div className="flex items-center justify-end gap-2">
          <Select className="w-36" value={channel} onChange={(e) => setChannel(e.target.value as 'whatsapp' | 'email')}><option value="whatsapp">WhatsApp</option><option value="email">Email</option></Select>
          <Button onClick={run} loading={busy} disabled={!text.trim()}><Send className="h-4 w-4" /> Test</Button>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        {r && (
          <div className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={ACTION[r.action].tone}>{ACTION[r.action].label}</Badge>
              {r.match && <span className="text-xs text-muted">Matched “{r.match.question}” by {METHOD[r.match.method]} ({Math.round(r.match.score * 100)}%)</span>}
              {typeof r.confidence === 'number' && <span className="text-xs text-muted">AI confidence {Math.round(r.confidence * 100)}%</span>}
            </div>
            {r.reply && <p className="whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-sm">{r.reply}</p>}
            {(r.note || r.escalationReason) && <p className="text-xs text-muted">{r.note ?? r.escalationReason}</p>}
            {!r.match && r.related.length > 0 && <p className="text-xs text-muted">Close but not certain: {r.related.map((x) => `“${x.question}” (${Math.round(x.score * 100)}%)`).join(', ')}. Add this wording to one of them to make it certain.</p>}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

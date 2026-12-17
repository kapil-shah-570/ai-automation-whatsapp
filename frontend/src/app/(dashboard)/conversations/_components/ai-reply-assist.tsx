'use client';
import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { api, errorMessage } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { toast } from '@/stores/toast-store';

interface Draft { reply: string; confidence: number; intent?: string; escalate: boolean; escalationReason?: string; sources: { title: string }[] }

/** Asks the AI support agent (grounded on the knowledge base) for a draft reply the agent can edit. */
export const AiReplyAssist = ({ conversationId, onUse }: { conversationId: string; onUse: (text: string) => void }) => {
  const can = usePermission();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(false);
  if (!can('ai:use')) return null;
  const suggest = async () => {
    setLoading(true);
    try { setDraft(await api.post<Draft>(`/ai/support/conversations/${conversationId}/draft`)); }
    catch (e) { toast.error('AI suggestion unavailable', errorMessage(e)); }
    finally { setLoading(false); }
  };
  return (
    <div className="mb-2">
      {draft ? (
        <div className="rounded-lg border border-default bg-surface-2/60 p-2 text-sm">
          <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
            <Badge tone="purple">AI draft</Badge>
            <span className="text-muted">confidence {Math.round(draft.confidence * 100)}%{draft.intent ? ` · ${draft.intent}` : ''}</span>
            {draft.escalate && <Badge tone="yellow">Suggests human review: {draft.escalationReason}</Badge>}
          </div>
          <p className="whitespace-pre-wrap">{draft.reply}</p>
          {!!draft.sources.length && <p className="mt-1 text-[11px] text-muted">Sources: {draft.sources.map((s) => s.title).join(', ')}</p>}
          <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => { onUse(draft.reply); setDraft(null); }}>Use draft</Button><Button size="sm" variant="ghost" onClick={() => setDraft(null)}>Dismiss</Button></div>
        </div>
      ) : <Button size="sm" variant="ghost" onClick={suggest} loading={loading}><Sparkles className="h-3.5 w-3.5" /> Suggest reply with AI</Button>}
    </div>
  );
};

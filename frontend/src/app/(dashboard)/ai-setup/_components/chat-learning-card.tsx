'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { GraduationCap, ListChecks, RefreshCw, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ConfirmDialog, Switch } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatNumber, timeAgo } from '@/lib/utils';
import type { ChatMemoryOverview } from '@/types/api';
import type { AiSettings, SaveAi } from '../_lib/types';
import { LearnedRepliesModal } from './learned-replies-modal';

/** Learning from the team's past WhatsApp and email replies: on/off, progress, "learn now", review and forget. */
export function ChatLearningCard({ ai, editable, canTeach, save }: { ai: AiSettings; editable: boolean; canTeach: boolean; save: SaveAi }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const q = useQuery({ queryKey: ['chat-memory'], queryFn: () => api.get<ChatMemoryOverview>('/chat-memory'), refetchInterval: (r) => (r.state.data?.learning ? 3000 : false) });
  const learn = useMutationToast(() => api.post('/chat-memory/learn'), { success: 'Learning from your chats now', invalidate: [['chat-memory']] });
  const forget = useMutationToast(() => api.delete<{ deleted: number }>('/chat-memory'), { success: (r) => `Forgot ${r.deleted} learned replies`, invalidate: [['chat-memory'], ['chat-memory-items']], onSuccess: () => setConfirm(false) });
  const d = q.data;
  const on = ai.learnFromChats !== false;

  return (
    <Card>
      <CardHeader title="Learn from all your chats" description="The AI studies the answers sent to customers on WhatsApp and email, and uses them for new questions." />
      <CardBody className="space-y-4">
        <Switch checked={on} disabled={!editable} onChange={(v) => save({ learnFromChats: v })} label="Learn from past replies" description="When you connect an AI, it first reads all your past chats. After that it learns a few minutes after your team replies. The AI's own good answers are added after a day, if nobody had to correct them. Names, emails and phone numbers are hidden. Your trained answers and knowledge always come first." />
        {d && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <GraduationCap className="h-5 w-5 text-brand-600" />
            <Badge tone={d.total ? 'green' : 'gray'}>{formatNumber(d.total)} replies learned</Badge>
            {d.total > 0 && <span className="text-xs text-muted">{formatNumber(d.fromTeam)} from your team · {formatNumber(d.fromAi)} from the AI</span>}
            <span className="text-xs text-muted">{formatNumber(d.messages)} messages saved, none are removed automatically</span>
            {d.learning ? <Badge tone="blue">Learning…</Badge> : d.lastRunAt && <span className="text-xs text-muted">Last checked {timeAgo(d.lastRunAt)}</span>}
            {d.error && <span className="text-xs text-red-600">Last run failed: {d.error}</span>}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {canTeach && <Button size="sm" variant="outline" disabled={!on} loading={learn.isPending || d?.learning} onClick={() => learn.mutate()}><RefreshCw className="h-4 w-4" /> Learn now</Button>}
          <Button size="sm" variant="outline" disabled={!d?.total} onClick={() => setOpen(true)}><ListChecks className="h-4 w-4" /> See what it learned</Button>
          {canTeach && <Button size="sm" variant="ghost" disabled={!d?.total} onClick={() => setConfirm(true)}><Trash2 className="h-4 w-4" /> Forget all</Button>}
        </div>
      </CardBody>
      {open && <LearnedRepliesModal open onClose={() => setOpen(false)} canDelete={canTeach} />}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => forget.mutate()} loading={forget.isPending} danger
        title="Forget everything learned from chats?" message="The AI stops using past replies. Your messages stay saved. It learns again from new replies (if learning is on)." confirmLabel="Forget all" />
    </Card>
  );
}

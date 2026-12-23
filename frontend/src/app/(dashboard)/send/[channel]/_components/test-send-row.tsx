'use client';
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { FlaskConical, MessageCircle } from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { ApiError, api, errorMessage } from '@/lib/api-client';
import { toast } from '@/stores/toast-store';
import { messageStatus } from '@/lib/message-status';
import { MessageStatusPill } from '@/components/shared/message-status-pill';
import { channelLabel, type Channel } from '../_lib/send-utils';

const FINAL = ['delivered', 'read', 'failed', 'blocked', 'cancelled'];

interface Props { channel: Channel; defaultTo?: string; payload: Record<string, unknown> | null }

/** Sends one real message to the person testing, then shows whether it arrived. */
export function TestSendRow({ channel, defaultTo = '', payload }: Props) {
  const [to, setTo] = useState(defaultTo);
  const [messageId, setMessageId] = useState<string | null>(null);
  // Problems are shown next to the button (not only as a toast), with a link to fix them when there is one.
  const [problem, setProblem] = useState<{ text: string; chatLink?: string } | null>(null);
  const send = useMutation({
    mutationFn: () => api.post<{ messageId: string }>('/messaging/test', { channel, to, ...payload }),
    onSuccess: (r) => { setMessageId(r.messageId); toast.success('Test sent'); },
    onError: (e) => {
      const details = e instanceof ApiError ? (e.details as { chatLink?: string } | undefined) : undefined;
      setProblem({ text: errorMessage(e), chatLink: details?.chatLink });
    },
  });
  const status = useQuery({
    queryKey: ['test-send', messageId], enabled: !!messageId,
    queryFn: () => api.get<{ status: string; error: string | null }>(`/messaging/test/${messageId}`),
    refetchInterval: (q) => (FINAL.includes(q.state.data?.status ?? '') ? false : 3000),
  });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="min-w-0 flex-1" type={channel === 'email' ? 'email' : 'tel'} value={to} onChange={(e) => setTo(e.target.value)} placeholder={channel === 'email' ? 'you@example.com' : '+977 98XXXXXXXX'} aria-label={`Your ${channelLabel(channel)} ${channel === 'email' ? 'address' : 'number'}`} />
        <Button size="sm" variant="outline" disabled={!payload || to.trim().length < 3} loading={send.isPending} onClick={() => { setMessageId(null); setProblem(null); send.mutate(); }}>
          <FlaskConical className="h-4 w-4" /> Test {channelLabel(channel)}
        </Button>
      </div>
      {problem && (
        <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
          <p>{problem.text}</p>
          {problem.chatLink && (
            <a href={problem.chatLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md bg-green-600 px-2.5 py-1.5 font-medium text-white hover:bg-green-700">
              <MessageCircle className="h-3.5 w-3.5" /> Open WhatsApp and send &quot;Hi&quot;
            </a>
          )}
        </div>
      )}
      {status.data && (
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <MessageStatusPill status={status.data.status} />
          <span className={status.data.error ? 'text-red-700 dark:text-red-400' : 'text-muted'}>{status.data.error ?? messageStatus(status.data.status).help}</span>
        </p>
      )}
    </div>
  );
}

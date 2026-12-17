'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { messageStatus } from '@/lib/message-status';
import { MessageStatusPill } from '@/components/shared/message-status-pill';
import { channelLabel, type Channel } from '../_lib/send-utils';

const FINAL = ['delivered', 'read', 'failed', 'blocked', 'cancelled'];

interface Props { channel: Channel; defaultTo?: string; payload: Record<string, unknown> | null }

/** Sends one real message to the person testing, then shows whether it arrived. */
export function TestSendRow({ channel, defaultTo = '', payload }: Props) {
  const [to, setTo] = useState(defaultTo);
  const [messageId, setMessageId] = useState<string | null>(null);
  const send = useMutationToast(() => api.post<{ messageId: string }>('/messaging/test', { channel, to, ...payload }), {
    success: 'Test sent',
    onSuccess: (r) => setMessageId(r.messageId),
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
        <Button size="sm" variant="outline" disabled={!payload || to.trim().length < 3} loading={send.isPending} onClick={() => { setMessageId(null); send.mutate(undefined); }}>
          <FlaskConical className="h-4 w-4" /> Test {channelLabel(channel)}
        </Button>
      </div>
      {status.data && (
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <MessageStatusPill status={status.data.status} />
          <span className={status.data.error ? 'text-red-700 dark:text-red-400' : 'text-muted'}>{status.data.error ?? messageStatus(status.data.status).help}</span>
        </p>
      )}
    </div>
  );
}

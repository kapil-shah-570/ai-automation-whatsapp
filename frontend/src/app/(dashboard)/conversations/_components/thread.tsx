'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bot, ExternalLink, Send, ShieldAlert, User as UserIcon } from 'lucide-react';
import { Button, ErrorState, PageLoader, Select, Tabs, Textarea } from '@/components/ui';
import { TemplateSender } from '@/components/whatsapp/template-sender';
import { AiReplyAssist } from './ai-reply-assist';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { cn, formatDateTime } from '@/lib/utils';
import type { Conversation, Message, User } from '@/types/api';
import { ChannelIcon } from './channel-icon';
import { MediaImage } from './media-image';
import { StatusIcon } from './status-icon';

const within24h = (d?: string) => !!d && Date.now() - new Date(d).getTime() < 24 * 3600_000;

/** Outbound emails are stored as HTML: show them as readable text in the thread. */
const emailText = (html: string) => html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h\d|li)>/gi, '\n\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, '\n\n').trim();

export function Thread({ id, onBack }: { id: string; onBack: () => void }) {
  const can = usePermission();
  const convo = useQuery({ queryKey: ['conversation', id], queryFn: () => api.get<Conversation>(`/conversations/${id}`) });
  const msgs = useQuery({ queryKey: ['messages', id], queryFn: () => api.get<Message[]>(`/conversations/${id}/messages?limit=100`) });
  const users = useQuery({ queryKey: ['users', 'all'], queryFn: () => api.get<User[]>('/users?limit=200') });
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'text' | 'template'>('text');
  const endRef = useRef<HTMLDivElement>(null);
  const inv = [['conversation', id], ['messages', id], ['conversations']];
  useEffect(() => { api.post(`/conversations/${id}/read`).catch(() => undefined); }, [id, msgs.data?.length]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.data?.length]);
  const send = useMutationToast((message: object) => api.post(`/conversations/${id}/messages`, { message }), { invalidate: inv, onSuccess: () => setText('') });
  const patch = useMutationToast((body: object) => api.patch(`/conversations/${id}`, body), { success: 'Conversation updated', invalidate: inv });
  const summarize = useMutationToast(() => api.post(`/ai/support/conversations/${id}/summarize`), { success: 'Summary updated', invalidate: inv });
  if (convo.isLoading) return <PageLoader />;
  if (!convo.data) return <ErrorState error={convo.error} />;
  const c = convo.data;
  const isEmail = c.channel === 'email';
  const open = isEmail || within24h(c.lastInboundAt);
  const effectiveMode = isEmail ? 'text' : open ? mode : 'template';
  return (
    <>
      <header className="flex flex-wrap items-center gap-2 border-b border-default bg-surface px-4 py-2.5">
        <button className="text-sm text-brand-600 md:hidden" onClick={onBack}>← Back</button>
        <div className="min-w-0 flex-1">
          <Link href={`/customers/${c.customerId._id}`} className="flex items-center gap-1 font-semibold hover:underline">{c.customerId.fullName}<ExternalLink className="h-3 w-3" /></Link>
          {isEmail
            ? <p className="flex items-center gap-1 text-xs text-muted"><ChannelIcon channel="email" className="h-3 w-3" />{c.customerId.email}{c.customerId.consent?.email?.status === 'opted_out' && <span className="text-red-600"> · unsubscribed</span>}</p>
            : <p className="flex items-center gap-1 text-xs text-muted"><ChannelIcon channel="whatsapp" className="h-3 w-3" />{c.customerId.phone} · {open ? <span className="text-green-600">24h window open</span> : 'Window closed: template required'}{c.customerId.consent?.whatsapp?.status === 'opted_out' && <span className="text-red-600"> · opted out</span>}</p>}
        </div>
        {can('conversations:reply') && <>
          <Button size="sm" variant={c.mode === 'ai' ? 'secondary' : 'outline'} onClick={() => patch.mutate({ mode: c.mode === 'ai' ? 'human' : 'ai' })} title="AI may auto-reply only in AI mode and when enabled in settings">
            {c.mode === 'ai' ? <><Bot className="h-4 w-4" /> AI handling</> : <><UserIcon className="h-4 w-4" /> Human handling</>}
          </Button>
          <Select aria-label="Assign" className="h-8 w-40 text-xs" value={c.assignedTo?._id ?? ''} onChange={(e) => patch.mutate({ assignedTo: e.target.value || null })}>
            <option value="">Unassigned</option>{users.data?.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </Select>
          {can('ai:use') && <Button size="sm" variant="ghost" onClick={() => summarize.mutate(undefined)} loading={summarize.isPending} title="AI summary of this conversation">Summarize</Button>}
          <Select aria-label="Status" className="h-8 w-28 text-xs" value={c.status} onChange={(e) => patch.mutate({ status: e.target.value })}><option value="open">Open</option><option value="pending">Pending</option><option value="closed">Closed</option></Select>
        </>}
      </header>
      {c.escalated?.at && <div className="flex items-center gap-2 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"><ShieldAlert className="h-4 w-4" /> Escalated to a human: {c.escalated.reason}</div>}
      {c.summary && <div className="border-b border-default bg-surface-2/60 px-4 py-2 text-xs"><b>AI summary{c.intent ? ` · ${c.intent}` : ''}:</b> {c.summary}</div>}
      <div className="flex-1 overflow-y-auto bg-app px-4 py-4">
        {msgs.isLoading ? <PageLoader /> : msgs.data?.map((m) => (
          <div key={m._id} className={cn('mb-2 flex', m.direction === 'outbound' ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[75%] rounded-xl px-3 py-2 text-sm shadow-sm', m.direction === 'outbound' ? 'rounded-br-sm bg-brand-600 text-white' : 'rounded-bl-sm bg-surface')}>
              {m.type === 'template' && <p className="mb-1 text-[11px] opacity-80">Template · {m.template?.name}</p>}
              {m.media?.id && m.direction === 'inbound' && (m.media.mimeType?.startsWith('image/') ? <MediaImage messageId={m._id} /> : <a className="underline" href={`/api/v1/whatsapp/media/${m._id}`} target="_blank" rel="noreferrer">Download {m.type}</a>)}
              {(m.media?.transcript || m.media?.description) && <p className="mt-1 rounded bg-black/5 px-2 py-1 text-xs italic dark:bg-white/10">{m.media.transcript ? `🎤 “${m.media.transcript}”` : `🤖 ${m.media.description}`}</p>}
              {m.media?.link && <a className="block underline" href={m.media.link} target="_blank" rel="noreferrer">{m.type}: {m.media.filename ?? 'attachment'}</a>}
              {m.subject && <p className={cn('mb-1 text-xs font-semibold', m.direction === 'outbound' ? 'text-white/90' : 'text-default')}>{m.subject}</p>}
              {m.body && <p className="whitespace-pre-wrap break-words">{m.channel === 'email' && m.direction === 'outbound' ? emailText(m.body) : m.body}</p>}
              <p className={cn('mt-1 flex items-center justify-end gap-1 text-[10px]', m.direction === 'outbound' ? 'text-white/80' : 'text-muted')}>
                {m.source === 'ai' && <Bot className="h-3 w-3" />}{m.sentBy?.fullName && `${m.sentBy.fullName} · `}{formatDateTime(m.createdAt)}{m.direction === 'outbound' && <StatusIcon s={m.status} />}
              </p>
              {m.error?.message && <p className="mt-1 rounded bg-black/20 px-1.5 py-0.5 text-[11px]">{m.error.message}</p>}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {can('conversations:reply') && (
        <footer className="border-t border-default bg-surface p-3">
          {open && !isEmail && <Tabs items={[{ key: 'text', label: 'Message' }, { key: 'template', label: 'Template' }]} value={mode} onChange={(k) => setMode(k as 'text' | 'template')} className="mb-2" />}
          {effectiveMode === 'text' ? (
            <>
              <AiReplyAssist conversationId={id} onUse={setText} />
              <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate({ type: 'text', text }); }}>
                <Textarea rows={isEmail ? 5 : 2} className="min-h-0" value={text} onChange={(e) => setText(e.target.value)} aria-label="Reply"
                  placeholder={isEmail ? 'Write your email reply… (Ctrl+Enter to send)' : 'Type a reply… ({{customer.firstName}} is supported)'}
                  onKeyDown={(e) => {
                    const sendKey = isEmail ? e.key === 'Enter' && (e.ctrlKey || e.metaKey) : e.key === 'Enter' && !e.shiftKey;
                    if (sendKey) { e.preventDefault(); if (text.trim()) send.mutate({ type: 'text', text }); }
                  }} />
                <Button type="submit" loading={send.isPending} disabled={!text.trim()} aria-label="Send"><Send className="h-4 w-4" /></Button>
              </form>
              <p className="mt-1 text-[11px] text-muted">{isEmail ? 'Sent as an email reply in the same thread. ' : ''}Replying switches the conversation to human handling.</p>
            </>
          ) : (
            <div>{!open && <p className="mb-2 text-xs text-muted">The 24-hour customer service window is closed. WhatsApp requires an approved template to re-open the conversation.</p>}<TemplateSender onSend={(m) => send.mutate(m)} sending={send.isPending} /></div>
          )}
        </footer>
      )}
    </>
  );
}

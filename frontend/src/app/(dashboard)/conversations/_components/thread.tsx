'use client';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, BellOff, Bot, CheckCircle2, ExternalLink, Hand, Send, ShieldAlert, User as UserIcon } from 'lucide-react';
import { Button, ErrorState, PageLoader, Select, Spinner, Tabs, Textarea } from '@/components/ui';
import { TemplateSender } from '@/components/whatsapp/template-sender';
import { AiReplyAssist } from './ai-reply-assist';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { REALTIME_CONNECTED, useRealtime } from '@/hooks/use-realtime';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { cn, formatDate, timeAgo } from '@/lib/utils';
import type { Conversation, Message, User } from '@/types/api';
import { ChannelIcon } from './channel-icon';
import { QaModal } from '../../trained-answers/_components/qa-modal';
import { emailText, MessageBubble } from './message-bubble';
import { SENDER_STYLES } from './message-source';
import { useThreadMessages } from './use-thread-messages';

const within24h = (d?: string) => !!d && Date.now() - new Date(d).getTime() < 24 * 3600_000;
const dayKey = (d: string) => new Date(d).toDateString();
/** Past this many rendered messages the browser skips laying out the ones off screen. */
const LAZY_RENDER_AFTER = 400;
const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export function Thread({ id, onBack }: { id: string; onBack: () => void }) {
  const can = usePermission();
  const qc = useQueryClient();
  const convo = useQuery({ queryKey: ['conversation', id], queryFn: () => api.get<Conversation>(`/conversations/${id}`) });
  const thread = useThreadMessages(id);
  const { messages, sync, patch: patchMessage, upsert, hasOlder, loadingOlder, loadOlder } = thread;
  const users = useQuery({ queryKey: ['users', 'all'], queryFn: () => api.get<User[]>('/users?limit=200') });
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'text' | 'template'>('text');
  // One key per message being written: a double click or a retried request can never send it twice.
  const sendKey = useRef(newKey());

  // Live updates for this conversation, merged into the loaded history.
  const onEvent = useCallback((event: string, data: unknown) => {
    const d = (data ?? {}) as { conversationId?: string; messageId?: string; status?: string; reason?: string; at?: string };
    if (event === REALTIME_CONNECTED) { void sync(); qc.invalidateQueries({ queryKey: ['conversation', id] }); return; }
    if (event === 'message.status' && d.messageId && d.status) { patchMessage(d.messageId, { status: d.status }); return; }
    if (d.conversationId !== id) return;
    if (event === 'conversation.escalated' && d.messageId) patchMessage(d.messageId, { needsHuman: { reason: d.reason, at: d.at } });
    if (event.startsWith('conversation.')) qc.invalidateQueries({ queryKey: ['conversation', id] });
    if (event === 'message.created' || event === 'conversation.updated') void sync();
  }, [id, qc, sync, patchMessage]);
  useRealtime(onEvent);
  useEffect(() => { void sync(); }, [sync]); // history cached from an earlier visit: fetch only what is new

  // Scrolling: start at the newest message, load older ones near the top, keep the view still while they load.
  const scroller = useRef<HTMLDivElement>(null);
  const topSentinel = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const anchor = useRef<{ height: number; top: number } | null>(null);
  const [unseen, setUnseen] = useState(0);
  const loaded = messages.length > 0;
  useEffect(() => {
    const root = scroller.current, el = topSentinel.current;
    if (!root || !el || !loaded || !hasOlder || loadingOlder) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      anchor.current = { height: root.scrollHeight, top: root.scrollTop };
      void loadOlder();
    }, { root, rootMargin: '600px 0px 0px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [loaded, hasOlder, loadingOlder, loadOlder]);
  const firstId = messages[0]?._id;
  const last = messages.at(-1);
  const lastId = last?._id;
  const lastMine = last?.direction === 'outbound' && last.source === 'agent';
  useLayoutEffect(() => {
    const root = scroller.current;
    if (root && anchor.current) { root.scrollTop = root.scrollHeight - anchor.current.height + anchor.current.top; anchor.current = null; }
  }, [firstId]);
  const toBottom = useCallback(() => { const root = scroller.current; if (root) root.scrollTop = root.scrollHeight; atBottom.current = true; setUnseen(0); }, []);
  useLayoutEffect(() => {
    if (!lastId) return;
    if (atBottom.current || lastMine) toBottom();
    else setUnseen((n) => n + 1); // counts messages that arrive while the agent reads older ones
  }, [lastId, lastMine, toBottom]);
  const onScroll = () => {
    const root = scroller.current;
    if (!root) return;
    atBottom.current = root.scrollHeight - root.scrollTop - root.clientHeight < 120;
    if (atBottom.current && unseen) setUnseen(0);
  };

  // "Teach this reply": the answer that was sent, with what the customer asked just before it.
  const canTeach = can('knowledge:manage');
  const [teaching, setTeaching] = useState<{ question: string; answer: string; key: string } | null>(null);
  const teach = useCallback((m: Message) => {
    const asked = messages.slice(0, messages.findIndex((x) => x._id === m._id)).reverse().find((x) => x.direction === 'inbound' && (x.body || x.media?.transcript));
    setTeaching({ key: m._id, question: (asked?.body || asked?.media?.transcript || '').replace(/\s+/g, ' ').trim().slice(0, 500), answer: (m.channel === 'email' ? emailText(m.body!) : m.body!).slice(0, 4000) });
  }, [messages]);

  const inbound = messages.filter((m) => m.direction === 'inbound').length;
  useEffect(() => { api.post(`/conversations/${id}/read`).then(() => qc.invalidateQueries({ queryKey: ['conversations'] })).catch(() => undefined); }, [id, inbound, qc]);

  const inv = [['conversation', id], ['conversations'], ['escalations']];
  const send = useMutationToast((message: object) => api.post<Message>(`/conversations/${id}/messages`, { message, idempotencyKey: sendKey.current }), {
    invalidate: inv,
    onSuccess: (m) => { setText(''); sendKey.current = newKey(); if (m?._id) upsert([m]); toBottom(); },
  });
  const patch = useMutationToast((body: object) => api.patch(`/conversations/${id}`, body), { success: 'Conversation updated', invalidate: inv });
  const takeOver = useMutationToast(() => api.post(`/conversations/${id}/takeover`), { success: 'You are handling this conversation: AI is paused', invalidate: inv });
  const acknowledge = useMutationToast(() => api.post(`/conversations/${id}/acknowledge`), { success: 'Alert acknowledged', invalidate: inv });
  const resolve = useMutationToast((resumeAi: boolean) => api.post(`/conversations/${id}/resolve`, { resumeAi }), { success: 'Conversation resolved', invalidate: inv });
  const summarize = useMutationToast(() => api.post(`/ai/support/conversations/${id}/summarize`), { success: 'Summary updated', invalidate: inv });

  if (convo.isLoading) return <PageLoader />;
  if (!convo.data) return <ErrorState error={convo.error} />;
  const c = convo.data;
  const isEmail = c.channel === 'email';
  const open = isEmail || within24h(c.lastInboundAt);
  const effectiveMode = isEmail ? 'text' : open ? mode : 'template';
  const esc = c.escalated?.at ? c.escalated : null;
  const ackBy = esc?.acknowledgedBy ? users.data?.find((u) => u.id === esc.acknowledgedBy)?.fullName : undefined;
  const replier = can('conversations:reply');
  const lazy = messages.length > LAZY_RENDER_AFTER;
  const sendText = () => { if (text.trim() && !send.isPending) send.mutate({ type: 'text', text }); };
  return (
    <>
      {teaching && <QaModal key={teaching.key} title="Teach this reply" saveLabel="Teach it" initial={{ question: teaching.question, answer: teaching.answer }} onClose={() => setTeaching(null)}
        onSave={(d) => api.post('/trained-answers', { ...d, source: 'conversation' })} />}
      <header className="flex flex-wrap items-center gap-2 border-b border-default bg-surface px-4 py-2.5">
        <button className="text-sm text-brand-600 md:hidden" onClick={onBack}>← Back</button>
        <div className="min-w-0 flex-1 basis-3/5 sm:basis-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:flex-nowrap">
            <Link href={`/customers/${c.customerId._id}`} className="flex min-w-0 items-center gap-1 font-semibold hover:underline"><span className="truncate">{c.customerId.fullName}</span><ExternalLink className="h-3 w-3 shrink-0" /></Link>
            <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-px text-[11px] font-medium ring-1 ring-inset', c.mode === 'ai' ? SENDER_STYLES.ai.badge : SENDER_STYLES.human.badge)}>
              {c.mode === 'ai' ? <><Bot className="h-3 w-3" />AI handling</> : <><UserIcon className="h-3 w-3" />Human handling</>}
            </span>
          </div>
          {isEmail
            ? <p className="flex items-center gap-1 text-xs text-muted"><ChannelIcon channel="email" className="h-3 w-3" />{c.customerId.email}{c.customerId.consent?.email?.status === 'opted_out' && <span className="text-red-600"> · unsubscribed</span>}</p>
            : <p className="flex items-center gap-1 text-xs text-muted"><ChannelIcon channel="whatsapp" className="h-3 w-3" />{c.customerId.phone} · {open ? <span className="text-green-600">24h window open</span> : 'Window closed: template required'}{c.customerId.consent?.whatsapp?.status === 'opted_out' && <span className="text-red-600"> · opted out</span>}</p>}
        </div>
        {replier && <>
          {c.mode === 'ai'
            ? <Button size="sm" variant="outline" onClick={() => takeOver.mutate(undefined)} loading={takeOver.isPending} title="Pause the AI and handle this conversation yourself"><Hand className="h-4 w-4" /> Take over</Button>
            : <Button size="sm" variant="secondary" onClick={() => patch.mutate({ mode: 'ai' })} loading={patch.isPending} title="Let the AI answer this customer's next messages again (when auto-reply is on in AI settings)"><Bot className="h-4 w-4" /> Resume AI</Button>}
          <Select aria-label="Assign" className="h-8 w-40 text-xs" value={c.assignedTo?._id ?? ''} onChange={(e) => patch.mutate({ assignedTo: e.target.value || null })}>
            <option value="">Unassigned</option>{users.data?.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </Select>
          {can('ai:use') && <Button size="sm" variant="ghost" onClick={() => summarize.mutate(undefined)} loading={summarize.isPending} title="AI summary of this conversation">Summarize</Button>}
          {c.status !== 'closed' && <Button size="sm" variant="outline" onClick={() => resolve.mutate(true)} loading={resolve.isPending} title="Close the conversation. It reopens when the customer writes again, and the AI may answer"><CheckCircle2 className="h-4 w-4 text-green-600" /> Resolve</Button>}
          <Select aria-label="Status" className="h-8 w-28 text-xs" value={c.status} onChange={(e) => patch.mutate({ status: e.target.value, ...(e.target.value === 'closed' ? { mode: 'ai' } : {}) })}><option value="open">Open</option><option value="pending">Pending</option><option value="closed">Closed</option></Select>
        </>}
      </header>
      {esc && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-100">
          <span className="flex items-center gap-1.5 font-semibold"><ShieldAlert className="h-4 w-4 shrink-0" />Human assistance required</span>
          <span className="min-w-0 flex-1 text-xs">AI replies are paused. {esc.reason} · {timeAgo(esc.at)}{esc.acknowledgedAt && ` · acknowledged${ackBy ? ` by ${ackBy}` : ''}`}</span>
          {!esc.acknowledgedAt && <span className="flex items-center gap-1.5 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-medium text-white"><span className="h-1.5 w-1.5 animate-ping rounded-full bg-white" />Alerting team</span>}
          {esc.messageId && <button className="text-xs font-medium underline" onClick={() => document.getElementById(`msg-${esc.messageId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}>Show message</button>}
          {replier && !esc.acknowledgedAt && <Button size="sm" variant="danger" onClick={() => acknowledge.mutate(undefined)} loading={acknowledge.isPending}><BellOff className="h-4 w-4" /> Acknowledge</Button>}
          {replier && <Button size="sm" variant="outline" onClick={() => resolve.mutate(true)} loading={resolve.isPending && resolve.variables === true} title="Mark it handled and let the AI answer again">Resolve &amp; resume AI</Button>}
        </div>
      )}
      {c.summary && <div className="border-b border-default bg-surface-2/60 px-4 py-2 text-xs"><b>AI summary{c.intent ? ` · ${c.intent}` : ''}:</b> {c.summary}</div>}
      <div className="relative min-h-0 flex-1">
        <div ref={scroller} onScroll={onScroll} className="h-full overflow-y-auto bg-app px-4 py-4">
          {thread.isLoading ? <PageLoader /> : thread.error ? <ErrorState error={thread.error} onRetry={thread.refetch} /> : <>
            <div ref={topSentinel} className="flex h-8 items-center justify-center text-xs text-muted">
              {loadingOlder ? <><Spinner className="h-4 w-4" /><span className="ml-2">Loading earlier messages…</span></> : hasOlder ? null : messages.length ? 'Start of conversation' : 'No messages yet'}
            </div>
            {messages.map((m, i) => (
              <Fragment key={m._id}>
                {(i === 0 || dayKey(m.createdAt) !== dayKey(messages[i - 1]!.createdAt)) && (
                  <div className="my-3 flex justify-center"><span className="rounded-full bg-surface px-3 py-0.5 text-[11px] text-muted shadow-sm">{formatDate(m.createdAt, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
                )}
                <div className={lazy ? '[contain-intrinsic-size:auto_84px] [content-visibility:auto]' : undefined}><MessageBubble m={m} onTeach={canTeach && m.direction === 'outbound' && (m.source === 'agent' || m.source === 'ai') && m.body ? teach : undefined} /></div>
              </Fragment>
            ))}
          </>}
        </div>
        {unseen > 0 && (
          <button onClick={toBottom} className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-xs font-medium text-white shadow-lg hover:bg-brand-700">
            <ArrowDown className="h-3.5 w-3.5" />{unseen} new message{unseen === 1 ? '' : 's'}
          </button>
        )}
      </div>
      {replier && (
        <footer className="border-t border-default bg-surface p-3">
          {open && !isEmail && <Tabs items={[{ key: 'text', label: 'Message' }, { key: 'template', label: 'Template' }]} value={mode} onChange={(k) => setMode(k as 'text' | 'template')} className="mb-2" />}
          {effectiveMode === 'text' ? (
            <>
              <AiReplyAssist conversationId={id} onUse={setText} />
              <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); sendText(); }}>
                <Textarea rows={isEmail ? 5 : 2} className="min-h-0" value={text} onChange={(e) => setText(e.target.value)} aria-label="Reply"
                  placeholder={isEmail ? 'Write your email reply… (Ctrl+Enter to send)' : 'Type a reply… ({{customer.firstName}} is supported)'}
                  onKeyDown={(e) => {
                    const sendIt = isEmail ? e.key === 'Enter' && (e.ctrlKey || e.metaKey) : e.key === 'Enter' && !e.shiftKey;
                    if (sendIt) { e.preventDefault(); sendText(); }
                  }} />
                <Button type="submit" loading={send.isPending} disabled={!text.trim()} aria-label="Send"><Send className="h-4 w-4" /></Button>
              </form>
              <p className="mt-1 text-[11px] text-muted">{isEmail ? 'Sent as an email reply in the same thread. ' : ''}Replying pauses the AI for this conversation{esc && !esc.acknowledgedAt ? ' and stops the team alert' : ''}. Labels such as AI or Human show only here, never to the customer.</p>
            </>
          ) : (
            <div>{!open && <p className="mb-2 text-xs text-muted">The 24-hour customer service window is closed. WhatsApp requires an approved template to re-open the conversation.</p>}<TemplateSender onSend={(m) => send.mutate(m)} sending={send.isPending} /></div>
          )}
        </footer>
      )}
    </>
  );
}

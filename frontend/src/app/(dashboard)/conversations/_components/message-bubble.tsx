'use client';
import { memo } from 'react';
import { Bot, GraduationCap, Megaphone, ShieldAlert, User as UserIcon, UserRound } from 'lucide-react';
import { downloadFile } from '@/lib/api-client';
import { cn, formatDateTime } from '@/lib/utils';
import type { Message } from '@/types/api';
import { MediaImage } from './media-image';
import { StatusIcon } from './status-icon';
import { AUTOMATED_SOURCE, SENDER_STYLES, senderKind, type SenderKind } from './message-source';

/** Outbound emails are stored as HTML: show them as readable text in the thread. */
export const emailText = (html: string) => html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h\d|li)>/gi, '\n\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, '\n\n').trim();

const KIND_ICON: Record<SenderKind, typeof Bot> = { customer: UserRound, ai: Bot, human: UserIcon, automated: Megaphone };

/** Dashboard-only label saying who wrote the message. Never part of the message itself. */
export function SenderBadge({ m }: { m: Message }) {
  const kind = senderKind(m);
  const s = SENDER_STYLES[kind];
  const Icon = KIND_ICON[kind];
  const title = kind === 'automated' ? `Automated: ${AUTOMATED_SOURCE[m.source] ?? m.source}` : kind === 'ai' && m.ai?.confidence !== undefined ? `AI reply · ${Math.round(m.ai.confidence * 100)}% confident` : s.label;
  return (
    <span title={title} className={cn('inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-semibold tracking-wide uppercase ring-1 ring-inset', s.badge)}>
      <Icon className="h-2.5 w-2.5" />{s.label}
    </span>
  );
}

/** One message in the thread. Memoized: a long history re-renders only the messages that changed. */
export const MessageBubble = memo(function MessageBubble({ m, onTeach }: { m: Message; onTeach?: (m: Message) => void }) {
  const kind = senderKind(m);
  const s = SENDER_STYLES[kind];
  const out = m.direction === 'outbound';
  const flagged = !!m.needsHuman?.at;
  const who = kind === 'human' ? m.sentBy?.fullName : kind === 'automated' ? AUTOMATED_SOURCE[m.source] : undefined;
  return (
    <div id={`msg-${m._id}`} className={cn('mb-2 flex flex-col', out ? 'items-end' : 'items-start')}>
      <div className={cn('mb-0.5 flex items-center gap-1.5 px-1 text-[11px] text-muted', out && 'flex-row-reverse')}>
        <SenderBadge m={m} />
        {who && <span className="truncate">{who}</span>}
        {onTeach && <button type="button" onClick={() => onTeach(m)} className="inline-flex items-center gap-1 hover:text-default hover:underline" title="Save this answer, so the auto-reply gives it next time"><GraduationCap className="h-3 w-3" />Teach this reply</button>}
      </div>
      <div className={cn(
        'max-w-[75%] rounded-xl px-3 py-2 text-sm shadow-sm',
        flagged ? 'rounded-bl-sm bg-red-50 text-red-950 ring-2 ring-red-500 dark:bg-red-950/60 dark:text-red-50' : s.bubble,
      )}>
        {flagged && (
          <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
            <ShieldAlert className="h-3 w-3 shrink-0" />Needs a human{m.needsHuman?.reason ? `: ${m.needsHuman.reason}` : ''}
          </p>
        )}
        {m.type === 'template' && <p className="mb-1 text-[11px] opacity-80">Template · {m.template?.name}</p>}
        {m.media?.id && !out && (m.media.mimeType?.startsWith('image/') ? <MediaImage messageId={m._id} /> : <button type="button" className="underline" onClick={() => void downloadFile(`/whatsapp/media/${m._id}`, m.media?.filename || `${m.type}-${m._id}`).catch(() => undefined)}>Download {m.type}</button>)}
        {(m.media?.transcript || m.media?.description) && <p className="mt-1 rounded bg-black/5 px-2 py-1 text-xs italic dark:bg-white/10">{m.media.transcript ? `🎤 “${m.media.transcript}”` : `🤖 ${m.media.description}`}</p>}
        {m.media?.link && <a className="block underline" href={m.media.link} target="_blank" rel="noreferrer">{m.type}: {m.media.filename ?? 'attachment'}</a>}
        {m.subject && <p className={cn('mb-1 text-xs font-semibold', out ? 'text-white/90' : 'text-default')}>{m.subject}</p>}
        {m.body && <p className="whitespace-pre-wrap break-words">{m.channel === 'email' && out ? emailText(m.body) : m.body}</p>}
        <p className={cn('mt-1 flex items-center justify-end gap-1 text-[10px]', flagged ? 'text-red-700/80 dark:text-red-200/80' : s.meta)}>
          {formatDateTime(m.createdAt)}{out && <StatusIcon s={m.status} />}
        </p>
        {m.error?.message && <p className="mt-1 rounded bg-black/20 px-1.5 py-0.5 text-[11px]">{m.error.message}</p>}
      </div>
    </div>
  );
});

'use client';
import Link from 'next/link';
import { Send } from 'lucide-react';
import { Button, Card, CardBody } from '@/components/ui';
import { formatNumber } from '@/lib/utils';
import { channelLabel, type Channel } from '../_lib/send-utils';
import { ChecklistItem } from './checklist-item';

export interface ChannelEstimate {
  total: number; reachable: number; optedIn: number; reachableInWindow?: number; optedInInWindow?: number;
  /** Email only: people left out because their address does not work, and those whose address may not. */
  badEmail?: number; riskyEmail?: number;
  /** WhatsApp only: Meta's limit on new people per rolling 24 hours (null/absent = unlimited). */
  dailyLimit?: { tier: string | null; perDay: number; usedLast24h: number } | null;
}

/** "Sends over N days" when a WhatsApp template campaign is bigger than the number's daily messaging limit. */
const daysNeeded = (count: number, l: NonNullable<ChannelEstimate['dailyLimit']>) => {
  const today = Math.max(0, l.perDay - l.usedLast24h);
  return count <= today ? 1 : 1 + Math.ceil((count - today) / l.perDay);
};

interface Props {
  channels: Channel[]; purpose: 'marketing' | 'service';
  estimates: Partial<Record<Channel, ChannelEstimate | undefined>>; loading: boolean;
  audienceOk: boolean; contentOk: Record<Channel, boolean>; whenOk: boolean; when: 'now' | 'later';
  canSend: boolean; onSend: () => void;
  /** The WhatsApp message is written now or an instant template: it only reaches people who messaged in the last 24 hours. */
  instantWa?: boolean;
}

/** How many will get it. Instant WhatsApp templates only reach people who messaged in the last 24 hours. */
export const countFor = (e: ChannelEstimate | undefined, purpose: 'marketing' | 'service', instant = false) => {
  if (!e) return 0;
  if (instant) return (purpose === 'marketing' ? e.optedInInWindow : e.reachableInWindow) ?? 0;
  return purpose === 'marketing' ? e.optedIn : e.reachable;
};

/** Right-hand summary: how many people per channel, a checklist, and the big send button. */
export function SendSummary({ channels, purpose, estimates, loading, audienceOk, contentOk, whenOk, when, canSend, onSend, instantWa = false }: Props) {
  const instantOf = (c: Channel) => c === 'whatsapp' && instantWa;
  const counts = channels.map((c) => countFor(estimates[c], purpose, instantOf(c)));
  const total = counts.reduce((a, b) => a + b, 0);
  const ready = audienceOk && whenOk && channels.every((c) => contentOk[c]) && total > 0;
  return (
    <Card>
      <CardBody className="space-y-4">
        <p className="text-sm font-semibold">Summary</p>
        <div className={`grid gap-2 ${channels.length > 1 ? 'grid-cols-2' : ''}`}>
          {channels.map((c, i) => (
            <div key={c} className="rounded-xl bg-brand-50 p-4 text-center dark:bg-brand-900/20">
              <p className="text-3xl font-bold text-brand-700 dark:text-brand-300">{audienceOk ? (loading ? '…' : formatNumber(counts[i]!)) : '—'}</p>
              <p className="text-xs text-muted">will get the {channelLabel(c)}</p>
            </div>
          ))}
        </div>
        {channels.map((c) => {
          const e = estimates[c];
          if (!e) return null;
          return (
            <ul key={c} className="space-y-1 text-xs text-muted">
              {channels.length > 1 && <li className="font-medium text-default">{channelLabel(c)}</li>}
              <li>{formatNumber(e.total)} contacts selected · {formatNumber(e.reachable)} have {c === 'email' ? 'a working email address' : 'a phone number'} and did not unsubscribe</li>
              {!!e.badEmail && <li className="text-amber-700 dark:text-amber-400">{formatNumber(e.badEmail)} skipped: their email address does not work</li>}
              {purpose === 'marketing' && <li>{formatNumber(e.optedIn)} agreed to promotions{e.reachable > e.optedIn && <> · <span className="text-amber-700 dark:text-amber-400">{formatNumber(e.reachable - e.optedIn)} will be skipped</span></>}</li>}
              {instantOf(c) && <li>{formatNumber(countFor(e, purpose, true))} messaged you in the last 24 hours (a written message or instant template reaches only them)</li>}
              {c === 'whatsapp' && !instantOf(c) && e.dailyLimit && (() => {
                const n = countFor(e, purpose);
                const days = daysNeeded(n, e.dailyLimit);
                return <li>Your WhatsApp number may start chats with {formatNumber(e.dailyLimit.perDay)} new people a day ({formatNumber(e.dailyLimit.usedLast24h)} used in the last 24 hours).{days > 1 && <> <span className="text-amber-700 dark:text-amber-400">This send goes out over about {days} days</span>: the rest wait automatically. Meta raises the limit as you send good-quality messages.</>}</li>;
              })()}
            </ul>
          );
        })}
        <ul className="space-y-1 text-sm">
          <ChecklistItem ok={audienceOk}>Recipients chosen</ChecklistItem>
          {channels.map((c) => <ChecklistItem key={c} ok={contentOk[c]}>{channelLabel(c)} message ready</ChecklistItem>)}
          <ChecklistItem ok={whenOk}>{when === 'now' ? 'Sends right away' : 'Time chosen'}</ChecklistItem>
        </ul>
        <Button size="lg" className="w-full" disabled={!ready} onClick={onSend}>
          <Send className="h-4 w-4" /> {canSend ? (when === 'later' ? 'Schedule' : `Send to ${formatNumber(total)}`) : 'Save for approval'}
        </Button>
        {audienceOk && !loading && total === 0 && (
          <div className="space-y-1 text-xs text-amber-700 dark:text-amber-400">
            <p className="font-medium">Nobody in this selection can receive it yet. Why:</p>
            <ul className="list-disc space-y-0.5 pl-4">
              {channels.some((c) => (estimates[c]?.reachable ?? 0) === 0) && <li>No contact here has {channels.includes('email') ? 'a phone number or email' : 'a phone number'} (or they all unsubscribed).</li>}
              {purpose === 'marketing' && <li>Promotions only go to contacts marked as agreed. Use “Mark them as agreed” below if they did, or send a “Service update”.</li>}
              {instantWa && <li>A written message or instant template only reaches people who messaged you in the last 24 hours. Use a template approved by WhatsApp to reach everyone.</li>}
            </ul>
          </div>
        )}
        <p className="text-center text-xs text-muted"><Link href="/campaigns/new" className="hover:underline">Need more options? Advanced campaign editor</Link></p>
      </CardBody>
    </Card>
  );
}

'use client';
import Link from 'next/link';
import { Send } from 'lucide-react';
import { Button, Card, CardBody } from '@/components/ui';
import { formatNumber } from '@/lib/utils';
import { channelLabel, type Channel } from '../_lib/send-utils';
import { ChecklistItem } from './checklist-item';

export interface ChannelEstimate { total: number; reachable: number; optedIn: number }

interface Props {
  channels: Channel[]; purpose: 'marketing' | 'service';
  estimates: Partial<Record<Channel, ChannelEstimate | undefined>>; loading: boolean;
  audienceOk: boolean; contentOk: Record<Channel, boolean>; whenOk: boolean; when: 'now' | 'later';
  canSend: boolean; onSend: () => void;
}

export const countFor = (e: ChannelEstimate | undefined, purpose: 'marketing' | 'service') => (e ? (purpose === 'marketing' ? e.optedIn : e.reachable) : 0);

/** Right-hand summary: how many people per channel, a checklist, and the big send button. */
export function SendSummary({ channels, purpose, estimates, loading, audienceOk, contentOk, whenOk, when, canSend, onSend }: Props) {
  const counts = channels.map((c) => countFor(estimates[c], purpose));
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
              <li>{formatNumber(e.total)} contacts selected · {formatNumber(e.reachable)} have {c === 'email' ? 'an email address' : 'a phone number'} and did not unsubscribe</li>
              {purpose === 'marketing' && <li>{formatNumber(e.optedIn)} agreed to promotions{e.reachable > e.optedIn && <> · <span className="text-amber-700 dark:text-amber-400">{formatNumber(e.reachable - e.optedIn)} will be skipped</span></>}</li>}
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
          <p className="text-xs text-amber-700 dark:text-amber-400">Nobody in this selection can receive it yet.{purpose === 'marketing' && ' Promotions only go to contacts marked as opted in (open a contact → Consent).'}</p>
        )}
        <p className="text-center text-xs text-muted"><Link href="/campaigns/new" className="hover:underline">Need more options? Advanced campaign editor</Link></p>
      </CardBody>
    </Card>
  );
}

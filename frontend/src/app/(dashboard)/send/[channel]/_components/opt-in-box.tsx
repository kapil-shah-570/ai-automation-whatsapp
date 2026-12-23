'use client';
import { useState } from 'react';
import { UserCheck } from 'lucide-react';
import { Button, ConfirmDialog } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatNumber } from '@/lib/utils';
import type { CampaignAudience } from '@/types/api';
import { channelLabel, type Channel } from '../_lib/send-utils';

interface Props { channel: Channel; audience: CampaignAudience; skipped: number }

/** Promotions skip contacts not marked as opted in: lets the sender record that these people agreed, in one step. */
export function OptInBox({ channel, audience, skipped }: Props) {
  const [open, setOpen] = useState(false);
  const mark = useMutationToast(() => api.post<{ updated: number }>('/campaigns/opt-in', { channel, audience, confirm: true }), {
    success: (d) => `${formatNumber(d.updated)} contact(s) marked as agreed to ${channelLabel(channel)} promotions`,
    invalidate: [['campaign-estimate'], ['customers']],
    onSuccess: () => setOpen(false),
  });
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
      <p className="font-medium text-default">{formatNumber(skipped)} contact(s) will be skipped on {channelLabel(channel)}</p>
      <p className="mt-1 text-xs text-muted">Promotions only go to people marked as agreed to receive them. If these people did agree (in your shop, on a form, by phone or chat), mark them now. Or choose “Service update” for order, booking or account messages.</p>
      <Button size="sm" variant="outline" className="mt-2" onClick={() => setOpen(true)}><UserCheck className="h-4 w-4" /> Mark them as agreed</Button>
      <ConfirmDialog
        open={open} onClose={() => setOpen(false)} onConfirm={() => mark.mutate(undefined)} loading={mark.isPending}
        title={`Mark ${formatNumber(skipped)} contact(s) as agreed to promotions?`}
        message={`Only do this if these people agreed to get offers from you on ${channelLabel(channel)}. Sending promotions to people who did not agree can get your ${channel === 'whatsapp' ? 'WhatsApp number blocked by Meta' : 'emails marked as spam'}. People who unsubscribed are never changed. This is recorded on each contact and in the audit log.`}
        confirmLabel="Yes, they agreed"
      />
    </div>
  );
}

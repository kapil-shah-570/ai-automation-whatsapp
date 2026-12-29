'use client';
import { useSearchParams } from 'next/navigation';
import { PageHeader } from '@/components/shared/page-header';
import { MessageLog } from '@/components/messages';
import { RequirePermission } from '@/components/layout/require-permission';

/** Every WhatsApp and email message, sent and received, in one simple list. */
export function HistoryView() {
  const sp = useSearchParams();
  const get = (k: string) => sp.get(k) ?? undefined;
  return (
    <RequirePermission permission="conversations:read">
      <PageHeader title="Message history" description="Every WhatsApp and email message: who, what, when, and whether it arrived. Hover a status to see what it means." />
      <MessageLog initial={{ status: get('status'), campaignId: get('campaign'), channel: get('channel'), importId: get('file') }} />
    </RequirePermission>
  );
}

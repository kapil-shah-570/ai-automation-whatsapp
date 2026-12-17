'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { History } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/ui';
import { DataTable } from '@/components/tables/data-table';
import { RequirePermission } from '@/components/layout/auth-guard';
import { usePagedList } from '@/hooks/use-paged-list';
import type { HistoryMessage } from '@/types/api';
import { HistoryFilters } from './_components/history-filters';
import { historyColumns } from './_components/history-columns';

/** Every WhatsApp and email message, sent and received, in one simple list. */
function HistoryView() {
  const sp = useSearchParams();
  const list = usePagedList<HistoryMessage>('message-history', '/messaging/history', { status: sp.get('status') ?? undefined, campaignId: sp.get('campaign') ?? undefined }, 25);
  return (
    <RequirePermission permission="conversations:read">
      <PageHeader title="Message history" description="Every WhatsApp and email message: who, what, when, and whether it arrived. Hover a status to see what it means." />
      <div className="mb-4"><HistoryFilters params={list.params} set={list.set} /></div>
      <DataTable
        columns={historyColumns} rows={list.rows} rowKey={(m) => m._id} loading={list.isLoading} error={list.error} onRetry={list.refetch}
        meta={list.meta} onPageChange={list.setPage}
        empty={<EmptyState icon={<History className="h-6 w-6" />} title="No messages yet" description="Messages you send and receive will appear here." />}
      />
    </RequirePermission>
  );
}

export default function HistoryPage() {
  return <Suspense><HistoryView /></Suspense>;
}

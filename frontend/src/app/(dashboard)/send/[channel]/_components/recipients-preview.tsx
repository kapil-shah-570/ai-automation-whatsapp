'use client';
import Link from 'next/link';
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CheckCircle2, ListChecks, MinusCircle } from 'lucide-react';
import { Card, CardBody, CardHeader, Tabs } from '@/components/ui';
import { SearchInput } from '@/components/shared/search-input';
import { Pagination } from '@/components/tables/pagination';
import { api } from '@/lib/api-client';
import { formatDateTime, formatNumber } from '@/lib/utils';
import type { CampaignAudience, PageMeta } from '@/types/api';
import { channelLabel, type Channel } from '../_lib/send-utils';

interface PreviewRow { _id: string; fullName: string; phone?: string; email?: string; consent: string; lastInboundAt?: string; willGet: boolean; reason: string | null }
type Meta = PageMeta & { willGet: number; skipped: number; selected: number };

interface Props { channel: Channel; audience: CampaignAudience; purpose: 'marketing' | 'service'; needsWindow: boolean }

/** Every person in the selection: who will get the message, and why anyone is skipped. */
export function RecipientsPreview({ channel, audience, purpose, needsWindow }: Props) {
  const [show, setShow] = useState<'all' | 'will' | 'skipped'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['audience-preview', channel, audience, purpose, needsWindow, show, search, page], placeholderData: keepPreviousData,
    queryFn: () => api.post<{ data: PreviewRow[]; meta: Meta }>('/campaigns/audience-preview', { channel, audience, purpose, needsWindow, show, search: search || undefined, page, limit: 10 }, { raw: true }),
  });
  const meta = q.data?.meta;
  const reset = (fn: () => void) => { fn(); setPage(1); };
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><ListChecks className="h-4 w-4" /> Who gets this {channelLabel(channel)}</span>} description="Every person you selected, with the reason when someone is skipped." />
      <CardBody className="space-y-3">
        <Tabs value={show} onChange={(k) => reset(() => setShow(k as typeof show))} items={[
          { key: 'all', label: 'Everyone', count: meta?.selected },
          { key: 'will', label: 'Will get it', count: meta?.willGet },
          { key: 'skipped', label: 'Skipped', count: meta?.skipped },
        ]} />
        <SearchInput value={search} onChange={(v) => reset(() => setSearch(v))} placeholder="Find a person" />
        <ul className="divide-y divide-[var(--border)] text-sm">
          {q.data?.data.map((r) => (
            <li key={r._id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2">
              {r.willGet ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" aria-label="Will get it" /> : <MinusCircle className="h-4 w-4 shrink-0 text-amber-600" aria-label="Skipped" />}
              <Link href={`/customers/${r._id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{r.fullName}</Link>
              <span className="max-w-full pl-7 text-xs break-all text-muted sm:pl-0">{(channel === 'email' ? r.email : r.phone) ?? '—'}</span>
              <span className={`basis-full pl-7 text-xs ${r.willGet ? 'text-muted' : 'text-amber-700 dark:text-amber-400'}`}>
                {r.willGet ? `Will get it${r.lastInboundAt ? ` · last wrote to you ${formatDateTime(r.lastInboundAt)}` : ''}` : r.reason}
              </span>
            </li>
          ))}
          {!q.isLoading && !q.data?.data.length && <li className="py-4 text-center text-xs text-muted">Nobody here.</li>}
        </ul>
        {meta && meta.pages > 1 && <Pagination meta={meta} onPageChange={setPage} loading={q.isFetching} />}
        {meta && meta.skipped > 0 && <p className="text-xs text-muted">{formatNumber(meta.skipped)} skipped. WhatsApp and email rules protect your number and sender name; open a person to change their details or consent.</p>}
      </CardBody>
    </Card>
  );
}

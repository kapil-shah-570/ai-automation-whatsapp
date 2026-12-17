'use client';
import Link from 'next/link';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Card, Select, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, titleCase } from '@/lib/utils';
import type { AiInteraction } from '@/types/api';

export function ActivityTab() {
  const list = usePagedList<AiInteraction>('ai-interactions', '/ai/interactions');
  const columns: Column<AiInteraction>[] = [
    { key: 'createdAt', header: 'Time', cell: (i) => <span className="text-xs whitespace-nowrap text-muted">{formatDateTime(i.createdAt)}</span> },
    { key: 'kind', header: 'Type', cell: (i) => <Badge tone="purple">{titleCase(i.kind)}</Badge> },
    { key: 'io', header: 'Question → answer', cell: (i) => <div className="max-w-md text-xs"><p className="line-clamp-1 font-medium">{i.input}</p><p className="line-clamp-2 text-muted">{i.output ?? i.error}</p></div> },
    { key: 'conf', header: 'Confidence', cell: (i) => i.confidence != null ? <span className="text-xs">{Math.round(i.confidence * 100)}%</span> : '—' },
    { key: 'action', header: 'Outcome', cell: (i) => <div><StatusBadge status={i.action === 'auto_sent' ? 'sent' : i.action === 'escalated' ? 'escalated' : i.action} />{i.escalationReason && <p className="mt-0.5 max-w-48 text-[11px] text-muted">{i.escalationReason}</p>}</div> },
    { key: 'conv', header: '', cell: (i) => i.conversationId && <Link className="text-xs text-brand-600 hover:underline" href={`/conversations?id=${i.conversationId}`}>Open</Link> },
  ];
  return (
    <Card>
      <div className="flex gap-2 border-b border-default p-4">
        <Select className="w-44" aria-label="Type" value={String(list.params.kind ?? '')} onChange={(e) => list.set({ kind: e.target.value })}><option value="">All types</option>{['support_reply', 'support_draft', 'assistant', 'evaluation'].map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}</Select>
        <Select className="w-40" aria-label="Outcome" value={String(list.params.action ?? '')} onChange={(e) => list.set({ action: e.target.value })}><option value="">All outcomes</option>{['auto_sent', 'escalated', 'drafted', 'answered', 'blocked', 'error'].map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}</Select>
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(i) => i._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} empty="No AI activity yet." />
    </Card>
  );
}

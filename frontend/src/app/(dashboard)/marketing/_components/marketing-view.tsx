'use client';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, Input, Select, StatusBadge } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { AiStatusBanner } from '@/components/ai/ai-status-banner';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, titleCase } from '@/lib/utils';
import type { MarketingContent } from '@/types/api';
import { ContentModal } from './content-modal';
import { GenerateModal } from './generate-modal';
import { TYPES, typeLabel } from '../_lib/utils';

export function MarketingView() {
  const sp = useSearchParams();
  const router = useRouter();
  const list = usePagedList<MarketingContent>('marketing', '/marketing');
  const [generating, setGenerating] = useState(false);
  const openId = sp.get('content');
  const setOpen = (id: string | null) => router.replace(id ? `/marketing?content=${id}` : '/marketing');
  const columns: Column<MarketingContent>[] = [
    { key: 'title', header: 'Content', cell: (c) => <div><p className="font-medium">{c.title}</p><p className="text-xs text-muted">{typeLabel(c.type)}</p></div> },
    { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
    { key: 'versions', header: 'Versions', cell: (c) => <span className="text-xs text-muted">v{c.currentVersion} of {c.versions.length}</span> },
    { key: 'warn', header: '', cell: (c) => (c.versions.find((v) => v.n === c.currentVersion)?.warnings?.length ? <Badge tone="yellow">Review claims</Badge> : null) },
    { key: 'updatedAt', header: 'Updated', cell: (c) => <span className="text-xs text-muted">{formatDateTime(c.updatedAt)}</span> },
  ];
  return (
    <RequirePermission permission="marketing:use">
      <PageHeader title="AI Marketing" description="Generate on-brand copy from your brand settings, refine it, and send it for approval before it is used." actions={<Button onClick={() => setGenerating(true)}><Sparkles className="h-4 w-4" /> Generate content</Button>} />
      <AiStatusBanner />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-default p-4 max-sm:[&>select]:w-[calc(50%-0.375rem)]">
          <Input className="w-56" placeholder="Search…" aria-label="Search" onChange={(e) => list.set({ search: e.target.value })} />
          <Select className="w-52" aria-label="Type" value={String(list.params.type ?? '')} onChange={(e) => list.set({ type: e.target.value })}><option value="">All types</option>{TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Select>
          <Select className="w-44" aria-label="Status" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}><option value="">All statuses</option>{['draft', 'pending_approval', 'changes_requested', 'rejected', 'approved', 'used', 'archived'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>
        </div>
        <DataTable columns={columns} rows={list.rows} rowKey={(c) => c._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={(c) => setOpen(c._id)} empty="No content yet. Generate your first piece." />
      </Card>
      {generating && <GenerateModal onClose={() => setGenerating(false)} onCreated={(id) => { setGenerating(false); setOpen(id); }} />}
      {openId && <ContentModal id={openId} onClose={() => setOpen(null)} />}
    </RequirePermission>
  );
}
